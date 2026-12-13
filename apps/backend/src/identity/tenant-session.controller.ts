import { Controller, Get, Post, Req, Res, Inject, HttpCode, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BrowserCsrf, readSessionCookie, clearSessionCookie } from './browser-auth';
import type { SessionClass } from './mfa-login-policy';

export const SESSION_HTTP_AUTHORITY=Symbol('SESSION_HTTP_AUTHORITY');
export const SESSION_HTTP_CSRF=Symbol('SESSION_HTTP_CSRF');
export interface SessionHttpAuthority {
  // Read current authority from PostgreSQL. No cached authorization or activity
  // renewal on this probe. Return null if quota-restricted or not authorized.
  identity(secret: string, cls: SessionClass): Promise<{userId:string;sessionClass:SessionClass}|null>;
  // Resolve only on committed revocation or confirmed inactive/missing session.
  revokeOwn(secret: string, cls: SessionClass): Promise<void>;
}
function singleHeader(req: IncomingMessage, name: string): string | undefined {
  const values:string[]=[];
  for(let i=0;i<req.rawHeaders.length;i+=2){
    if(req.rawHeaders[i].toLowerCase()===name) values.push(req.rawHeaders[i+1]);
  }
  return values.length===1 ? values[0] : undefined;
}

// C16 API16-15 / API16-21: candidate routes, NOT imported into AppModule.
// Tenant surface only; administrative origin and routes must remain separate.
// No mutation through GET, no token in response except bound CSRF.
@Controller()
export class TenantSessionController {
  constructor(@Inject(SESSION_HTTP_AUTHORITY) private readonly authority: SessionHttpAuthority,
    @Inject(SESSION_HTTP_CSRF) private readonly csrf: BrowserCsrf) {}

  @Get('me')
  async me(@Req() req: IncomingMessage, @Res({passthrough:true}) res: ServerResponse) {
    res.setHeader('Cache-Control','no-store');
    const secret=readSessionCookie('tenant',singleHeader(req,'cookie'));
    if(!secret) throw new UnauthorizedException();
    const identity=await this.authority.identity(secret,'tenant');
    if(!identity||identity.sessionClass!=='tenant') throw new UnauthorizedException();
    return {user_id:identity.userId,session_class:'tenant',csrf_token:this.csrf.issue('tenant',secret)};
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() req: IncomingMessage, @Res({passthrough:true}) res: ServerResponse):Promise<void> {
    res.setHeader('Cache-Control','no-store');
    const secret=readSessionCookie('tenant',singleHeader(req,'cookie'));
    if(!secret||!this.csrf.allows(req.method??'',singleHeader(req,'origin'),'tenant',secret,
      singleHeader(req,'x-csrf-token'))) throw new ForbiddenException();
    await this.authority.revokeOwn(secret,'tenant');
    res.setHeader('Set-Cookie',clearSessionCookie('tenant'));
  }
}
