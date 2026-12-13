import * as argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { Argon2Library, PasswordHasher } from './password-hasher';
import { TotpVerifier } from './totp-verifier';

// Concrete library adapters. Instantiate one PasswordHasher per server process,
// not per request, to preserve its shared concurrency bound. No fallback.
const argon2Library: Argon2Library = {
  argon2id: 2,
  async hash(password, options) {
    if (argon2.argon2id !== options.type) throw new Error('Unexpected Argon2id type');
    return argon2.hash(password, { ...options, raw: false });
  },
  async verify(encoded, password) {
    return argon2.verify(encoded, password);
  },
};

export function createPasswordHasher(capacity: number): PasswordHasher {
  return new PasswordHasher(argon2Library, capacity);
}

export function createTotpVerifier(): TotpVerifier<OTPAuth.Secret> {
  return new TotpVerifier<OTPAuth.Secret>({ Secret: OTPAuth.Secret, TOTP: OTPAuth.TOTP });
}
