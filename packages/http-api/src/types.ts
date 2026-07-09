import "fastify";
import { TokenClaims } from "@hcs-mesh/core";

declare module "fastify" {
  interface FastifyRequest {
    user?: TokenClaims;
  }
}
