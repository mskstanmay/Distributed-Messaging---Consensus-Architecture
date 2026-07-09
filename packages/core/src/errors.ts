import { JsonValue } from "@hcs-mesh/contracts";

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string,
    public readonly details?: JsonValue,
  ) {
    super(message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: JsonValue) {
    super("VALIDATION_ERROR", 400, message, details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required.") {
    super("AUTHENTICATION_ERROR", 401, message);
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "Insufficient permissions.") {
    super("AUTHORIZATION_ERROR", 403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super("NOT_FOUND", 404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("CONFLICT", 409, message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Rate limit exceeded.") {
    super("RATE_LIMITED", 429, message);
  }
}

export class DependencyError extends AppError {
  constructor(message: string) {
    super("DEPENDENCY_ERROR", 503, message);
  }
}
