import { BadRequestException, PipeTransform } from '@nestjs/common';

export type Parser<T> = (value: unknown) => T;
type Shape = Record<string, Parser<unknown>>;
export const invalid = (): never => { throw new BadRequestException(); };

export function strictObject<S extends Shape>(value: unknown, shape: S): {
  [K in keyof S]: ReturnType<S[K]>
} {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return invalid();
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!Object.prototype.hasOwnProperty.call(shape, key)) return invalid();
  }
  const output = Object.create(null);
  for (const [key, parse] of Object.entries(shape)) {
    output[key] = parse(Object.prototype.hasOwnProperty.call(input, key) ? input[key] : undefined);
  }
  return output;
}

export class StrictObjectPipe<S extends Shape> implements PipeTransform {
  constructor(private readonly shape: S) {}
  transform(value: unknown) { return strictObject(value, this.shape); }
}

export const optional = <T>(parser: Parser<T>): Parser<T | undefined> =>
  value => value === undefined ? undefined : parser(value);

export const boundedText = (max: number): Parser<string> => value => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) return invalid();
  return value;
};

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid: Parser<string> = value => {
  if (typeof value !== 'string' || !uuidPattern.test(value)) return invalid();
  return value.toLowerCase();
};

export const oneOf = <T extends string>(allowed: readonly T[]): Parser<T> => value => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) return invalid();
  return value as T;
};

export const queryInteger = (min: number, max: number): Parser<number> => value => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) return invalid();
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) return invalid();
  return n;
};
