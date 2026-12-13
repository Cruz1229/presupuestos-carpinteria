// C16 ID16-10 / PI16-12. Adapter for an evaluated OTPAuth-compatible library.
// No homegrown OTP calculation. Timestamp and clock health must be server-owned.
export interface OtpLibrary<Secret> {
  Secret: { fromHex(hex: string): Secret };
  TOTP: new (options: { secret: Secret; algorithm: 'SHA1'; digits: 6; period: 30 }) => {
    validate(options: { token: string; timestamp: number; window: 0 }): number | null;
  };
}

export class TotpVerifier<Secret> {
  constructor(private readonly library: OtpLibrary<Secret>) {}

  acceptedStep(seed: Buffer, token: string, now: Date, last: bigint | null,
    clockTrusted: boolean): bigint | null {
    const ms = now.getTime();
    if (clockTrusted !== true || !Number.isSafeInteger(ms) || ms < 30000 ||
        !Buffer.isBuffer(seed) || seed.length < 20 || seed.length > 64 ||
        typeof token !== 'string' || !/^[0-9]{6}$/.test(token) ||
        (last !== null && (typeof last !== 'bigint' || last < 0n))) return null;
    const step = Math.floor(ms / 30000);
    const verifier = new this.library.TOTP({secret:this.library.Secret.fromHex(seed.toString('hex')),
      algorithm:'SHA1',digits:6,period:30});
    // Check each exact interval independently, rejecting ambiguous matches and replay.
    const matches: bigint[] = [];
    for (const offset of [-1,0,1]) {
      const candidate = step + offset;
      const delta = verifier.validate({token,timestamp:candidate*30000,window:0});
      if (delta === 0) matches.push(BigInt(candidate));
      else if (delta !== null) throw new Error('Unexpected OTP library result');
    }
    if (matches.length !== 1 || (last !== null && matches[0] <= last)) return null;
    return matches[0];
  }
}
