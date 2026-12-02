import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { toErrorBody } from './all-exceptions.filter';

describe('toErrorBody', () => {
  it('maps HttpException with a string message', () => {
    expect(toErrorBody(new NotFoundException('Member not found'), 'req-1')).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Member not found',
      requestId: 'req-1',
    });
  });

  it('turns validation message arrays into details', () => {
    const body = toErrorBody(new BadRequestException(['planId must be an integer']), 'req-2');
    expect(body).toMatchObject({ statusCode: 400, message: 'Validation failed', details: ['planId must be an integer'] });
  });

  it('keeps structured details from domain errors', () => {
    const body = toErrorBody(new ConflictException({ message: 'Duplicate phone', details: { field: 'phone' } }), 'r');
    expect(body).toMatchObject({ statusCode: 409, error: 'Conflict', message: 'Duplicate phone', details: { field: 'phone' } });
  });

  it('hides internals of unknown errors', () => {
    const body = toErrorBody(new Error('ER_ACCESS_DENIED: password for user root'), 'r');
    expect(body).toEqual({ statusCode: 500, error: 'Internal Server Error', message: 'An unexpected error occurred.', requestId: 'r' });
    expect(JSON.stringify(body)).not.toContain('root');
  });

  it('maps throttling to 429', () => {
    expect(toErrorBody(new ThrottlerException(), 'r').statusCode).toBe(429);
  });
});
