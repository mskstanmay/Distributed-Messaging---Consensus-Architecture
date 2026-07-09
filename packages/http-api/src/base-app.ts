import cors from "@fastify/cors";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { FastifyInstance } from "fastify";
import { AppError, AuthenticationError } from "@hcs-mesh/core";
import { ErrorEnvelope } from "@hcs-mesh/contracts";
import { MetricsStore } from "./metrics";
import "./types";

export interface DependencyCheck {
  name: string;
  check: () => Promise<{ ok: boolean; detail: string }>;
}

export interface BaseAppOptions {
  serviceName: string;
  serviceVersion: string;
  port: number;
  dependencyChecks?: DependencyCheck[];
}

export async function createBaseApp(options: BaseAppOptions): Promise<{
  app: FastifyInstance;
  metrics: MetricsStore;
}> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
    },
  });
  const metrics = new MetricsStore();

  await app.register(cors, { origin: true });
  await app.register(swagger, {
    openapi: {
      info: {
        title: "HCS Mesh Platform API",
        version: options.serviceVersion,
      },
    },
  });
  await app.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: {
      docExpansion: "list",
    },
  });

  app.addHook("onResponse", async () => {
    metrics.incrementRequests();
  });

  app.setErrorHandler((error, request, reply) => {
    const requestId = request.id;
    if (error instanceof AppError) {
      const envelope: ErrorEnvelope = {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId,
      };
      reply.code(error.statusCode).send(envelope);
      return;
    }

    const envelope: ErrorEnvelope = {
      code: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : "Unexpected internal error.",
      requestId,
    };
    request.log.error(error);
    reply.code(500).send(envelope);
  });

  app.get("/health/live", async () => ({
    ok: true,
    service: options.serviceName,
    timestamp: new Date().toISOString(),
  }));

  app.get("/health/ready", async (_, reply) => {
    const checks = await Promise.all(
      (options.dependencyChecks ?? []).map(async (dependency) => ({
        name: dependency.name,
        ...(await dependency.check()),
      })),
    );

    const ok = checks.every((dependency) => dependency.ok);
    reply.code(ok ? 200 : 503);
    return {
      ok,
      service: options.serviceName,
      version: options.serviceVersion,
      dependencies: checks,
    };
  });

  app.get("/info", async () => ({
    service: options.serviceName,
    version: options.serviceVersion,
    port: options.port,
    startedAt: metrics.getStartedAt(),
  }));

  app.get("/metrics", async (_, reply) => {
    reply.type("text/plain; version=0.0.4");
    return metrics.render(options.serviceName, options.serviceVersion);
  });

  app.get("/openapi.json", async () => app.swagger());

  return { app, metrics };
}

export function extractBearerToken(authorization?: string): string {
  if (!authorization || !authorization.startsWith("Bearer ")) {
    throw new AuthenticationError("Bearer token is required.");
  }

  return authorization.slice("Bearer ".length).trim();
}
