import { HttpException, HttpStatus } from '@nestjs/common';

/** Error with a stable machine-readable code, rendered as {"code","message"}. */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
  ) {
    super({ code, message }, status);
  }
}
