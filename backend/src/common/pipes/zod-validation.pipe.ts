import { PipeTransform, ArgumentMetadata, BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ZodSchema, ZodError } from 'zod';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  private readonly logger = new Logger(ZodValidationPipe.name);

  constructor(private schema?: ZodSchema) {}

  transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type !== 'body' && metadata.type !== 'query' && metadata.type !== 'param') {
      return value;
    }

    if (!this.schema) {
      return value;
    }

    // If pipe is used at method level and metadata is a specific query param (e.g. @Query('businessAccountId')),
    // do not validate that single param with the body's object schema
    if (metadata.type !== 'body' && metadata.data) {
      return value;
    }

    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code,
        }));
        this.logger.warn(
          `Validation failed for ${metadata.type}: ${JSON.stringify(details)} | Payload: ${JSON.stringify(value)}`,
        );
        throw new BadRequestException({
          message: 'Validation failed',
          error: 'VALIDATION_ERROR',
          details,
        });
      }
      this.logger.warn(`Validation failed: ${error instanceof Error ? error.message : error}`);
      throw new BadRequestException('Validation failed');
    }
  }
}
