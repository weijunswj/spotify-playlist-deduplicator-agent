import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;

// Lazy retry check middleware - runs on every request to catch overdue retry jobs after hibernation
const lazyRetryMiddleware = t.middleware(async opts => {
  const { next } = opts;
  
  // Non-blocking check for overdue retry jobs
  // This ensures retry jobs resume even after sandbox hibernation
  const { lazyCheckRetryJobs } = await import('../lazyRetryCheck');
  lazyCheckRetryJobs().catch(err => {
    console.error('[Lazy Retry Middleware] Error:', err);
  });
  
  return next();
});

export const publicProcedure = t.procedure.use(lazyRetryMiddleware);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
