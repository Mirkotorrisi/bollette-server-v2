import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { RedisClientType } from '@redis/client';
import * as jwt from 'jsonwebtoken';

/**
 * Come AuthInterceptor, ma non blocca: se il token manca o non è valido
 * la richiesta prosegue senza req.user. Serve alle pagine pubbliche
 * (profilo, schedina condivisa) che mostrano qualcosa in più al proprietario.
 */
@Injectable()
export class OptionalAuthInterceptor implements NestInterceptor {
  constructor(@Inject('REDIS') private redis: RedisClientType) {}
  async intercept(context: ExecutionContext, next: CallHandler<any>) {
    const req = context.switchToHttp().getRequest();
    const token = req.headers['x-auth-token'];
    if (token) {
      try {
        const verified = jwt.verify(token, process.env.JWT_KEY);
        const id = String(verified['id']);
        if (await this.redis.get(id)) req.user = verified;
      } catch (error) {
        // token non valido: proseguiamo come anonimi
      }
    }
    return next.handle();
  }
}
