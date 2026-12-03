import { clearPhoneFlowCookie, currentPhoneFlowCookie, getSessionCookieName, getSessionCookieOptions, setPhoneFlowCookie } from "./_core/cookies";
import {
  approveRestaurantApplication,
  createRestaurantApplication,
  listPublicRestaurants,
  listPublicCities,
  searchPublicCatalog,
  listRestaurantApplications,
  createOwnerMenuCategory,
  updateOwnerMenuCategory,
  deleteOwnerMenuCategory,
  createOwnerMenuItem,
  updateOwnerMenuItem,
  deleteOwnerMenuItem,
  getRestaurantOwnerSummary,
  getRestaurantFinancialSummary,
  listPlatformFinancialSummaries,
  listOwnerTeam,
  addOwnerAdministrator,
  deleteOwnerAdministrator,
  addOwnerCourier,
  updateOwnerCourier,
  setOwnerCourierStatus,
  deleteOwnerCourier,
  createCustomerOrder,
  previewCustomerOrder,
  saveOwnerDiscount,
  deleteOwnerDiscount,
  saveOwnerPromoCode,
  deleteOwnerPromoCode,
  getCustomerOrderDetails,
  cancelCustomerOrder,
  submitCustomerOrderComplaint,
  getRestaurantOwnerDashboard,
  getUserAccessProfile,
  getPublicRestaurantMenu,
  listCustomerOrders,
  listOwnerNotifications,
  listOwnerOrders as listRestaurantOwnerOrders,
  markOwnerNotificationRead,
  registerPushToken,
  deactivatePushToken,
  registerDeliveryDriver,
  getDriverProfile,
  listOwnerDrivers,
  listOwnerCouriers,
  assignDriverToOrder,
  listDriverAssignments,
  updateDriverAssignmentStatus,
  setDriverAvailability,
  transferDriverToOrder,
  updateDriverLocation,
  getCustomerOrderTracking,
  setOwnerMenuItemAvailability,
  updateOwnerOrderStatus,
  updateRestaurantApplicationStatus,
  upsertOwnerHours,
  updateOwnerRestaurantProfile,
  uploadOwnerRestaurantImage,
} from "./db";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router, superAdminProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createCustomerPaymentIntent, getCustomerPaymentStatus, paymentConfig } from "./payments";
import { sdk } from "./_core/sdk";
import type { TrpcContext } from "./_core/context";
import {
  authenticateEmail,
  createAddress,
  deleteAddress,
  getAccountProfile,
  listAddresses,
  listFavorites,
  normalizeEmail,
  registerEmailAccount,
  requestPasswordReset,
  resendEmailVerification,
  resetPassword,
  setDefaultAddress,
  toggleFavorite,
  updateAccountProfile,
  updateAddress,
  verifyEmailAddress,
} from "./account";
import { getPhoneChallengeStatus, hashAuthContext, requestPhoneChallenge, verifyPhoneChallenge } from "./phone-auth";
import type { PhoneChannel } from "./_core/bots";
import { createOwnerCategory, deleteOwnerCategory, getOwnerOverview, listOwnerAuditLogs, listOwnerCategories, listOwnerOrders, listOwnerRestaurants, listOwnerUsers, updateOwnerCategory, updateOwnerRestaurant, writeAuditLog } from "./owner-admin";
import { ledgerCommissionRateBps } from "./ledger";
import { createOwnerStory, deleteOwnerStory, deleteOwnerStorySlide, getOwnerStoryStats, getPublicStory, listActiveStories, listOwnerStories, recordStoryView, setOwnerStoryStatus, updateOwnerStory, uploadOwnerStorySlide } from "./stories";

async function createPhoneSession(ctx: Pick<TrpcContext, "req" | "res">, user: any) {
  const sessionToken = await sdk.createSessionToken(user.openId, { name: user.name || "", authVersion: user.authVersion });
  ctx.res.cookie(getSessionCookieName(ctx.req), sessionToken, { ...getSessionCookieOptions(ctx.req), maxAge: 365 * 24 * 60 * 60 * 1000 });
  const access = await getUserAccessProfile(user.id);
  return { success: true as const, sessionToken, user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, access } };
}

function requestIp(req: TrpcContext["req"]) {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : Array.isArray(forwarded) ? forwarded[0] : undefined;
  return raw || req.ip || req.socket.remoteAddress || "unknown";
}

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  ownerAdmin: router({
    overview: superAdminProcedure.query(() => getOwnerOverview()),
    applications: superAdminProcedure.query(() => listRestaurantApplications()),
    approveApplication: superAdminProcedure.input(z.object({ applicationId: z.number().int().positive(), ownerUserId: z.number().int().positive().optional() })).mutation(async ({ ctx, input }) => { const result = await approveRestaurantApplication(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "restaurant_application.approved", entityType: "restaurant_application", entityId: input.applicationId, metadata: { ownerUserId: input.ownerUserId ?? null } }); return result; }),
    setApplicationStatus: superAdminProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["approved", "rejected", "suspended", "pending"]) })).mutation(async ({ ctx, input }) => { const result = await updateRestaurantApplicationStatus(input.id, input.status); await writeAuditLog({ actorUserId: ctx.user.id, action: `restaurant_application.${input.status}`, entityType: "restaurant_application", entityId: input.id }); return result; }),
    users: superAdminProcedure.query(() => listOwnerUsers()),
    orders: superAdminProcedure.query(() => listOwnerOrders()),
    restaurants: superAdminProcedure.query(() => listOwnerRestaurants()),
    financials: superAdminProcedure.query(async () => ({ commissionRateBps: ledgerCommissionRateBps(), restaurants: await listPlatformFinancialSummaries() })),
    updateRestaurant: superAdminProcedure.input(z.object({ id: z.number().int().positive(), name: z.string().trim().min(2).max(160), type: z.string().trim().min(1).max(80), address: z.string().trim().min(2).max(240), phone: z.string().trim().min(3).max(32), description: z.string().trim().max(5000).optional(), status: z.enum(["active", "suspended", "blocked"]) })).mutation(async ({ ctx, input }) => { const result = await updateOwnerRestaurant(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "restaurant.updated", entityType: "restaurant", entityId: input.id, metadata: { status: input.status } }); return result; }),
    categories: superAdminProcedure.input(z.object({ restaurantId: z.number().int().positive().optional() }).optional()).query(({ input }) => listOwnerCategories(input?.restaurantId)),
    createCategory: superAdminProcedure.input(z.object({ restaurantId: z.number().int().positive(), name: z.string().trim().min(1).max(120), sortOrder: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => { const result = await createOwnerCategory(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "menu_category.created", entityType: "menu_category", entityId: result.id, metadata: { restaurantId: input.restaurantId } }); return result; }),
    updateCategory: superAdminProcedure.input(z.object({ id: z.number().int().positive(), name: z.string().trim().min(1).max(120), sortOrder: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => { const result = await updateOwnerCategory(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "menu_category.updated", entityType: "menu_category", entityId: input.id }); return result; }),
    deleteCategory: superAdminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { const result = await deleteOwnerCategory(input.id); await writeAuditLog({ actorUserId: ctx.user.id, action: "menu_category.deleted", entityType: "menu_category", entityId: input.id }); return result; }),
    auditLogs: superAdminProcedure.query(() => listOwnerAuditLogs()),
    recordAccess: superAdminProcedure.mutation(async ({ ctx }) => { await writeAuditLog({ actorUserId: ctx.user.id, action: "owner_panel.accessed", entityType: "owner_panel" }); return { recorded: true }; }),
    stories: router({
      list: superAdminProcedure.query(() => listOwnerStories()),
      create: superAdminProcedure.input(z.object({ title: z.string().trim().min(2).max(160), description: z.string().trim().max(5000).optional(), ctaLabel: z.string().trim().max(80).optional(), ctaUrl: z.string().url().max(500).optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), sortOrder: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => { try { const result = await createOwnerStory(ctx.user.id, input); await writeAuditLog({ actorUserId: ctx.user.id, action: "story.created", entityType: "story", entityId: result.id }); return result; } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "INVALID_DATE_RANGE" || code === "INVALID_DATE") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте даты публикации." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось создать историю." }); } }),
      update: superAdminProcedure.input(z.object({ id: z.number().int().positive(), title: z.string().trim().min(2).max(160), description: z.string().trim().max(5000).optional(), ctaLabel: z.string().trim().max(80).optional(), ctaUrl: z.string().url().max(500).optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), sortOrder: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => { try { const result = await updateOwnerStory(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "story.updated", entityType: "story", entityId: input.id }); return result; } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "STORY_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "История не найдена." }); if (code === "INVALID_DATE_RANGE" || code === "INVALID_DATE") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте даты публикации." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить историю." }); } }),
      setStatus: superAdminProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["draft", "published", "archived"]) })).mutation(async ({ ctx, input }) => { try { const result = await setOwnerStoryStatus(input.id, input.status); await writeAuditLog({ actorUserId: ctx.user.id, action: `story.${input.status}`, entityType: "story", entityId: input.id }); return result; } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "STORY_NEEDS_SLIDE") throw new TRPCError({ code: "BAD_REQUEST", message: "Добавьте хотя бы один слайд перед публикацией." }); if (code === "STORY_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "История не найдена." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить статус истории." }); } }),
      remove: superAdminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { const result = await deleteOwnerStory(input.id); await writeAuditLog({ actorUserId: ctx.user.id, action: "story.deleted", entityType: "story", entityId: input.id }); return result; } catch { throw new TRPCError({ code: "NOT_FOUND", message: "История не найдена." }); } }),
      uploadSlide: superAdminProcedure.input(z.object({ storyId: z.number().int().positive(), data: z.string().max(25000000), contentType: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4"]), mediaKind: z.enum(["image", "video"]), caption: z.string().trim().max(500).optional(), durationMs: z.number().int().min(1500).max(30000).optional() })).mutation(async ({ ctx, input }) => { try { const result = await uploadOwnerStorySlide(input); await writeAuditLog({ actorUserId: ctx.user.id, action: "story.slide_uploaded", entityType: "story", entityId: input.storyId }); return result; } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "MEDIA_TOO_LARGE") throw new TRPCError({ code: "BAD_REQUEST", message: "Файл слишком большой: изображение до 6 МБ, видео до 18 МБ." }); if (code === "STORY_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "История не найдена." }); throw new TRPCError({ code: "BAD_REQUEST", message: "Не удалось загрузить слайд." }); } }),
      removeSlide: superAdminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { const result = await deleteOwnerStorySlide(input.id); await writeAuditLog({ actorUserId: ctx.user.id, action: "story.slide_deleted", entityType: "story_slide", entityId: input.id }); return result; } catch { throw new TRPCError({ code: "NOT_FOUND", message: "Слайд не найден." }); } }),
      stats: superAdminProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => { try { return await getOwnerStoryStats(input.id); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "История не найдена." }); } }),
    }),
  }),
  auth: router({
    me: publicProcedure.query(async ({ ctx }) => ctx.user ? ({ id: ctx.user.id, openId: ctx.user.openId, name: ctx.user.name, firstName: ctx.user.firstName, lastName: ctx.user.lastName, gender: ctx.user.gender, birthDate: ctx.user.birthDate, email: ctx.user.email, emailVerifiedAt: ctx.user.emailVerifiedAt, phone: ctx.user.phone, phoneVerifiedAt: ctx.user.phoneVerifiedAt, role: ctx.user.role, loginMethod: ctx.user.loginMethod, lastSignedIn: ctx.user.lastSignedIn, access: await getUserAccessProfile(ctx.user.id) }) : null),
    requestPhoneChallenge: publicProcedure.input(z.object({ phone: z.string().trim().min(12).max(16), channel: z.literal("max"), purpose: z.enum(["register", "login"]), name: z.string().trim().min(2).max(120).optional(), acceptTerms: z.boolean().optional(), acceptPrivacy: z.boolean().optional(), flowToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/).optional() })).mutation(async ({ input, ctx }) => {
      try {
        const result = await requestPhoneChallenge({ ...input, ipHash: hashAuthContext(requestIp(ctx.req)) });
        if (result.flowToken) setPhoneFlowCookie(ctx.req, ctx.res, result.flowToken);
        return result;
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (input.channel === "max") console.error("[Auth] MAX phone challenge failed", { purpose: input.purpose, errorCode: code || "UNKNOWN" });
        if (code === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите номер в формате +7XXXXXXXXXX." });
        if (code === "PHONE_ALREADY_REGISTERED") throw new TRPCError({ code: "CONFLICT", message: "Этот номер уже зарегистрирован. Войдите через подтверждение кода." });
        if (code === "PHONE_NOT_REGISTERED") throw new TRPCError({ code: "UNAUTHORIZED", message: "Номер не зарегистрирован или не подтверждён." });
        if (code === "CONSENTS_REQUIRED") throw new TRPCError({ code: "BAD_REQUEST", message: "Нужно принять пользовательское соглашение и политику конфиденциальности." });
        if (code === "CHALLENGE_TOO_SOON") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Повторная отправка доступна через минуту." });
        if (code === "CHALLENGE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много запросов кодов. Попробуйте позже." });
        if (["BOT_NOT_CONFIGURED", "BOT_AUTH_FAILED", "BOT_PROVIDER_ERROR", "BOT_USERNAME_UNAVAILABLE", "MAX_TLS_CA_MISSING", "MAX_TIMEOUT", "MAX_PROVIDER_UNAVAILABLE"].includes(code)) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Бот MAX временно недоступен. Повторите попытку через минуту." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось начать подтверждение номера." });
      }
    }),
    phoneChallengeStatus: publicProcedure.input(z.object({ challengeId: z.number().int().positive(), flowToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/).optional() })).query(async ({ input, ctx }) => {
      try { return await getPhoneChallengeStatus(input.challengeId, input.flowToken || currentPhoneFlowCookie(ctx.req)); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Сеанс подтверждения недействителен. Начните подтверждение заново." }); }
    }),
    verifyPhoneCode: publicProcedure.input(z.object({ challengeId: z.number().int().positive(), code: z.string().regex(/^\d{4}$/), flowToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/).optional() })).mutation(async ({ input, ctx }) => {
      try {
        const user = await verifyPhoneChallenge(input.challengeId, input.code, { flowToken: input.flowToken || currentPhoneFlowCookie(ctx.req), ipHash: hashAuthContext(requestIp(ctx.req)) });
        const result = await createPhoneSession(ctx, user);
        clearPhoneFlowCookie(ctx.req, ctx.res);
        return result;
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INVALID_CODE") throw new TRPCError({ code: "BAD_REQUEST", message: "Неверный код подтверждения." });
        if (code === "CODE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много попыток. Запросите новый код позже." });
        if (code === "CODE_EXPIRED" || code === "CHALLENGE_EXPIRED") throw new TRPCError({ code: "BAD_REQUEST", message: "Код истёк. Начните подтверждение номера заново." });
        if (code === "PROVIDER_NOT_BOUND" || code === "CHALLENGE_NOT_ALLOWED") throw new TRPCError({ code: "FORBIDDEN", message: "Сеанс подтверждения не соответствует этому устройству или аккаунту." });
        if (code === "PHONE_ALREADY_REGISTERED") throw new TRPCError({ code: "CONFLICT", message: "Этот номер уже зарегистрирован." });
        if (code === "PHONE_NOT_VERIFIED") throw new TRPCError({ code: "UNAUTHORIZED", message: "Номер не подтверждён для входа." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось подтвердить номер." });
      }
    }),
    register: publicProcedure.input(z.object({ name: z.string().trim().min(2).max(120), email: z.string().email().max(320), password: z.string().min(10).max(128), confirmPassword: z.string().min(10).max(128), acceptTerms: z.literal(true), acceptPrivacy: z.literal(true) }).refine((input) => input.password === input.confirmPassword, { message: "Пароли не совпадают", path: ["confirmPassword"] })).mutation(async ({ input }) => {
      try { return await registerEmailAccount(input); } catch (error) { const message = error instanceof Error ? error.message : ""; if (message === "EMAIL_ALREADY_EXISTS") throw new TRPCError({ code: "CONFLICT", message: "Пользователь с таким email уже зарегистрирован." }); if (message === "WEAK_PASSWORD") throw new TRPCError({ code: "BAD_REQUEST", message: "Пароль: минимум 10 символов, буквы разных регистров и цифра." }); if (message === "CONSENTS_REQUIRED") throw new TRPCError({ code: "BAD_REQUEST", message: "Нужно принять пользовательское соглашение и политику конфиденциальности." }); if (message === "EMAIL_DELIVERY_FAILED") throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Аккаунт не создан: не удалось отправить письмо подтверждения. Попробуйте позже." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось создать аккаунт." }); }
    }),
    verifyEmail: publicProcedure.input(z.object({ token: z.string().min(20).max(200) })).mutation(async ({ input }) => { try { return await verifyEmailAddress(input.token); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Ссылка подтверждения недействительна или истекла." }); } }),
    resendVerification: publicProcedure.input(z.object({ email: z.string().email().max(320) })).mutation(async ({ input }) => { try { return await resendEmailVerification(normalizeEmail(input.email)); } catch (error) { if (error instanceof Error && error.message === "RESEND_TOO_SOON") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Повторная отправка доступна через минуту." }); if (error instanceof Error && error.message === "EMAIL_DELIVERY_FAILED") throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Не удалось отправить письмо подтверждения. Попробуйте позже." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось обработать запрос." }); } }),
    login: publicProcedure.input(z.object({ email: z.string().email().max(320), password: z.string().min(1).max(128) })).mutation(async ({ input, ctx }) => { try { const user = await authenticateEmail(input.email, input.password); const token = await sdk.createSessionToken(user.openId, { name: user.name || "", authVersion: user.authVersion }); ctx.res.cookie(getSessionCookieName(ctx.req), token, { ...getSessionCookieOptions(ctx.req), maxAge: 365 * 24 * 60 * 60 * 1000 }); return { success: true, sessionToken: token, user: { id: user.id, name: user.name, email: user.email, emailVerifiedAt: user.emailVerifiedAt, role: user.role } }; } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "EMAIL_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "Сначала подтвердите email." }); if (code === "LOGIN_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много попыток. Попробуйте позже." }); throw new TRPCError({ code: "UNAUTHORIZED", message: "Неверный email или пароль." }); } }),
    requestPasswordReset: publicProcedure.input(z.object({ email: z.string().email().max(320) })).mutation(async ({ input }) => { try { return await requestPasswordReset(input.email); } catch (error) { if (error instanceof Error && error.message === "EMAIL_DELIVERY_FAILED") throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Не удалось отправить письмо восстановления. Попробуйте позже." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось обработать запрос." }); } }),
    resetPassword: publicProcedure.input(z.object({ token: z.string().min(20).max(200), password: z.string().min(10).max(128), confirmPassword: z.string().min(10).max(128) }).refine((input) => input.password === input.confirmPassword, { message: "Пароли не совпадают", path: ["confirmPassword"] })).mutation(async ({ input }) => { try { return await resetPassword(input.token, input.password); } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "WEAK_PASSWORD") throw new TRPCError({ code: "BAD_REQUEST", message: "Пароль: минимум 10 символов, буквы разных регистров и цифра." }); throw new TRPCError({ code: "BAD_REQUEST", message: "Ссылка восстановления недействительна или истекла." }); } }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(getSessionCookieName(ctx.req), {
        ...cookieOptions,
        maxAge: -1,
      });
      return {
        success: true,
      } as const;
    }),
    profile: protectedProcedure.query(({ ctx }) => getAccountProfile(ctx.user.id)),
    requestPhoneChange: protectedProcedure.input(z.object({ phone: z.string().trim().min(12).max(16), channel: z.literal("max") })).mutation(async ({ ctx, input }) => {
      try {
        const result = await requestPhoneChallenge({ ...input, purpose: "change_phone", userId: ctx.user.id, flowToken: currentPhoneFlowCookie(ctx.req), ipHash: hashAuthContext(requestIp(ctx.req)) });
        if (result.flowToken) setPhoneFlowCookie(ctx.req, ctx.res, result.flowToken);
        return result;
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите номер в формате +7XXXXXXXXXX." });
        if (code === "PHONE_ALREADY_REGISTERED") throw new TRPCError({ code: "CONFLICT", message: "Этот номер уже зарегистрирован в другом аккаунте." });
        if (code === "CHALLENGE_TOO_SOON") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Повторная отправка доступна через минуту." });
        if (code === "CHALLENGE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много запросов кодов. Попробуйте позже." });
        if (["BOT_NOT_CONFIGURED", "BOT_AUTH_FAILED", "BOT_PROVIDER_ERROR", "BOT_USERNAME_UNAVAILABLE", "MAX_TLS_CA_MISSING"].includes(code)) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Выбранный бот временно недоступен. Попробуйте другой способ." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось начать смену номера." });
      }
    }),
    requestProviderBinding: protectedProcedure.input(z.object({ phone: z.string().trim().min(12).max(16), channel: z.literal("max") })).mutation(async ({ ctx, input }) => {
      try { const result = await requestPhoneChallenge({ ...input, purpose: "bind_provider", userId: ctx.user.id, flowToken: currentPhoneFlowCookie(ctx.req), ipHash: hashAuthContext(requestIp(ctx.req)) });
        if (result.flowToken) setPhoneFlowCookie(ctx.req, ctx.res, result.flowToken);
        return result; }
      catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите номер в формате +7XXXXXXXXXX." });
        if (code === "PHONE_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "Сначала подтвердите текущий номер телефона." });
        if (code === "CHALLENGE_TOO_SOON") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Повторная отправка доступна через минуту." });
        if (code === "CHALLENGE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много запросов кодов. Попробуйте позже." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось начать привязку канала." });
      }
    }),
    verifyProviderBinding: protectedProcedure.input(z.object({ challengeId: z.number().int().positive(), code: z.string().regex(/^\d{4}$/), flowToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/).optional() })).mutation(async ({ ctx, input }) => {
      try { const user = await verifyPhoneChallenge(input.challengeId, input.code, { purpose: "bind_provider", userId: ctx.user.id, flowToken: input.flowToken || currentPhoneFlowCookie(ctx.req), ipHash: hashAuthContext(requestIp(ctx.req)) }); const result = await createPhoneSession(ctx, user); clearPhoneFlowCookie(ctx.req, ctx.res); return result; }
      catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INVALID_CODE") throw new TRPCError({ code: "BAD_REQUEST", message: "Неверный код подтверждения." });
        if (code === "CODE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много попыток. Запросите новый код позже." });
        if (["CODE_EXPIRED", "CHALLENGE_EXPIRED"].includes(code)) throw new TRPCError({ code: "BAD_REQUEST", message: "Код истёк. Начните привязку заново." });
        throw new TRPCError({ code: "FORBIDDEN", message: "Сеанс привязки недействителен. Начните заново." });
      }
    }),
    verifyPhoneChange: protectedProcedure.input(z.object({ challengeId: z.number().int().positive(), code: z.string().regex(/^\d{4}$/), flowToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/).optional() })).mutation(async ({ ctx, input }) => {
      try {
        const user = await verifyPhoneChallenge(input.challengeId, input.code, { purpose: "change_phone", userId: ctx.user.id, flowToken: input.flowToken || currentPhoneFlowCookie(ctx.req), ipHash: hashAuthContext(requestIp(ctx.req)) });
        const result = await createPhoneSession(ctx, user);
        clearPhoneFlowCookie(ctx.req, ctx.res);
        return result;
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INVALID_CODE") throw new TRPCError({ code: "BAD_REQUEST", message: "Неверный код подтверждения." });
        if (code === "CODE_RATE_LIMITED") throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много попыток. Запросите новый код позже." });
        if (["CODE_EXPIRED", "CHALLENGE_EXPIRED"].includes(code)) throw new TRPCError({ code: "BAD_REQUEST", message: "Код истёк. Начните смену номера заново." });
        if (["PROVIDER_NOT_BOUND", "PROVIDER_ALREADY_BOUND", "CHALLENGE_NOT_ALLOWED"].includes(code)) throw new TRPCError({ code: "FORBIDDEN", message: "Сеанс подтверждения не соответствует аккаунту. Начните заново." });
        if (code === "PHONE_ALREADY_REGISTERED") throw new TRPCError({ code: "CONFLICT", message: "Этот номер уже зарегистрирован в другом аккаунте." });
        if (code === "CHALLENGE_NOT_ALLOWED" || code === "PHONE_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "Сеанс подтверждения недействителен. Начните заново." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить номер." });
      }
    }),
    saveDiscount: protectedProcedure.input(z.object({ id: z.number().int().positive().optional(), menuItemId: z.number().int().positive().optional(), categoryId: z.number().int().positive().optional(), discountType: z.enum(["percent", "fixed"]), value: z.number().int().positive(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), isActive: z.boolean() })).mutation(async ({ ctx, input }) => { try { return await saveOwnerDiscount(ctx.user.id, input); } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "DISCOUNT_TARGET_REQUIRED") throw new TRPCError({ code: "BAD_REQUEST", message: "Выберите блюдо или категорию." }); if (code === "INVALID_DISCOUNT") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте размер скидки." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить скидку." }); } }),
    deleteDiscount: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { return await deleteOwnerDiscount(ctx.user.id, input.id); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "Скидка не найдена." }); } }),
    savePromoCode: protectedProcedure.input(z.object({ id: z.number().int().positive().optional(), code: z.string().trim().min(3).max(64), discountType: z.enum(["percent", "fixed"]), value: z.number().int().positive(), minOrderKopecks: z.number().int().min(0), usageLimit: z.number().int().positive().optional(), usagePerUserLimit: z.number().int().positive().optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), isActive: z.boolean() })).mutation(async ({ ctx, input }) => { try { return await saveOwnerPromoCode(ctx.user.id, input); } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "PROMO_DUPLICATE") throw new TRPCError({ code: "CONFLICT", message: "Такой промокод уже есть у этого заведения." }); if (code === "INVALID_PROMO_CODE") throw new TRPCError({ code: "BAD_REQUEST", message: "Код: минимум 3 символа, только буквы, цифры, _ или -." }); if (code === "INVALID_DISCOUNT") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте размер скидки." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить промокод." }); } }),
    deletePromoCode: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { return await deleteOwnerPromoCode(ctx.user.id, input.id); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "Промокод не найден." }); } }),
    updateProfile: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().max(32).optional() })).mutation(async ({ ctx, input }) => { try { return await updateAccountProfile(ctx.user.id, input); } catch (error) { if (error instanceof Error && error.message === "PHONE_CHANGE_REQUIRES_CONFIRMATION") throw new TRPCError({ code: "CONFLICT", message: "Для смены подтверждённого номера нужно пройти подтверждение через MAX." }); throw error; } }),
    addresses: router({
      list: protectedProcedure.query(({ ctx }) => listAddresses(ctx.user.id)),
      create: protectedProcedure.input(z.object({ city: z.string().trim().min(2).max(120), street: z.string().trim().min(2).max(160), house: z.string().trim().min(1).max(32), entrance: z.string().trim().max(16).optional(), floor: z.string().trim().max(16).optional(), apartment: z.string().trim().max(16).optional(), intercom: z.string().trim().max(32).optional(), comment: z.string().trim().max(500).optional(), isDefault: z.boolean().optional() })).mutation(({ ctx, input }) => createAddress(ctx.user.id, input)),
      update: protectedProcedure.input(z.object({ id: z.number().int().positive(), city: z.string().trim().min(2).max(120), street: z.string().trim().min(2).max(160), house: z.string().trim().min(1).max(32), entrance: z.string().trim().max(16).optional(), floor: z.string().trim().max(16).optional(), apartment: z.string().trim().max(16).optional(), intercom: z.string().trim().max(32).optional(), comment: z.string().trim().max(500).optional(), isDefault: z.boolean().optional() })).mutation(({ ctx, input }) => { const { id, ...address } = input; return updateAddress(ctx.user.id, id, address); }),
      remove: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ ctx, input }) => deleteAddress(ctx.user.id, input.id)),
      setDefault: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ ctx, input }) => setDefaultAddress(ctx.user.id, input.id)),
    }),
  }),
  favorites: router({
    list: protectedProcedure.query(({ ctx }) => listFavorites(ctx.user.id)),
    toggle: protectedProcedure.input(z.object({ type: z.enum(["restaurant", "dish"]), id: z.number().int().positive(), favorite: z.boolean() })).mutation(({ ctx, input }) => toggleFavorite(ctx.user.id, input.type, input.id, input.favorite)),
  }),

  restaurantApplications: router({
    submit: protectedProcedure
      .input(z.object({
        name: z.string().trim().min(2).max(160),
        type: z.string().trim().min(2).max(80),
        address: z.string().trim().min(5).max(240),
        phone: z.string().trim().min(7).max(32),
        contact: z.string().trim().min(2).max(120),
        description: z.string().trim().max(4000).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        try {
          return await createRestaurantApplication(input, ctx.user?.id);
        } catch {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить заявку. Попробуйте позже." });
        }
      }),
    list: adminProcedure.query(async () => {
      try {
        return await listRestaurantApplications();
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить заявки." });
      }
    }),
    approve: adminProcedure
      .input(z.object({ applicationId: z.number().int().positive(), ownerUserId: z.number().int().positive().optional() }))
      .mutation(async ({ input }) => {
        try {
          return await approveRestaurantApplication(input);
        } catch (error) {
          if (error instanceof Error && error.message === "APPLICATION_NOT_FOUND") {
            throw new TRPCError({ code: "NOT_FOUND", message: "Заявка не найдена." });
          }
          if (error instanceof Error && error.message === "OWNER_NOT_FOUND") {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Пользователь-владелец не найден. Проверьте ID аккаунта." });
          }
          if (error instanceof Error && error.message === "OWNER_REQUIRED") {
            throw new TRPCError({ code: "BAD_REQUEST", message: "У заявки нет связанного аккаунта. Укажите ID существующего пользователя." });
          }
          if (error instanceof Error && error.message === "APPLICATION_NOT_PENDING") {
            throw new TRPCError({ code: "CONFLICT", message: "Заявка уже обработана и не может быть одобрена повторно." });
          }
          if (error instanceof Error && error.message === "APPLICATION_ALREADY_APPROVED") {
            throw new TRPCError({ code: "CONFLICT", message: "Заявка уже одобрена с другим владельцем." });
          }
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось одобрить заявку и создать заведение." });
        }
      }),
    setStatus: adminProcedure
      .input(z.object({ id: z.number().int().positive(), status: z.enum(["approved", "rejected", "suspended", "pending"]) }))
      .mutation(async ({ input }) => {
        try {
          return await updateRestaurantApplicationStatus(input.id, input.status);
        } catch (error) {
          if (error instanceof Error && error.message === "APPLICATION_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заявка не найдена." });
          if (error instanceof Error && error.message === "APPLICATION_REQUIRES_APPROVAL") throw new TRPCError({ code: "CONFLICT", message: "Сначала одобрите заявку через операцию создания заведения." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить статус заявки." });
        }
      }),
  }),

  restaurants: router({
    cities: publicProcedure.query(async () => {
      try {
        return await listPublicCities();
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить города." });
      }
    }),
    listPublic: publicProcedure.input(z.object({ city: z.string().trim().max(120).optional() }).optional()).query(async ({ input }) => {
      try {
        return await listPublicRestaurants(input?.city);
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить заведения." });
      }
    }),
    search: publicProcedure.input(z.object({ query: z.string().trim().max(120), city: z.string().trim().max(120).optional() })).query(async ({ input }) => {
      try {
        return await searchPublicCatalog(input.query, input.city);
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось выполнить поиск каталога." });
      }
    }),
    menu: publicProcedure.input(z.object({ restaurantId: z.number().int().positive() })).query(async ({ input }) => {
      try {
        return await getPublicRestaurantMenu(input.restaurantId);
      } catch (error) {
        if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заведение не найдено." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить меню." });
      }
    }),
  }),

  stories: router({
    listActive: publicProcedure.query(() => listActiveStories()),
    details: publicProcedure.input(z.object({ storyId: z.number().int().positive() })).query(async ({ input }) => { try { return await getPublicStory(input.storyId); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "История недоступна." }); } }),
    view: publicProcedure.input(z.object({ storyId: z.number().int().positive(), slideId: z.number().int().positive().optional(), viewerKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional() })).mutation(async ({ ctx, input }) => { try { return await recordStoryView(input.storyId, input.slideId, ctx.user?.id, input.viewerKey); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "История недоступна." }); } }),
  }),

  customerOrders: router({
    list: protectedProcedure.query(async ({ ctx }) => listCustomerOrders(ctx.user.id)),
    details: protectedProcedure.input(z.object({ orderId: z.number().int().positive() })).query(async ({ ctx, input }) => {
      try { return await getCustomerOrderDetails(ctx.user.id, input.orderId); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден." }); }
    }),
    cancel: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), reason: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
      try { return await cancelCustomerOrder(ctx.user.id, input.orderId, input.reason); }
      catch (error) { if (error instanceof Error && error.message === "CANNOT_CANCEL_ORDER") throw new TRPCError({ code: "CONFLICT", message: "Заказ уже принят в работу и не может быть отменён через приложение." }); throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден." }); }
    }),
    complaint: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), reason: z.string().trim().min(10).max(1000) })).mutation(async ({ ctx, input }) => {
      try { return await submitCustomerOrderComplaint(ctx.user.id, input.orderId, input.reason); }
      catch (error) { if (error instanceof Error && error.message === "COMPLAINT_NOT_AVAILABLE") throw new TRPCError({ code: "CONFLICT", message: "Жалобу можно подать после доставки заказа." }); throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден." }); }
    }),
    tracking: protectedProcedure.input(z.object({ orderId: z.number().int().positive() })).query(async ({ ctx, input }) => {
      try { return await getCustomerOrderTracking(ctx.user.id, input.orderId); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Заказ для отслеживания не найден." }); }
    }),
    preview: protectedProcedure
      .input(z.object({ restaurantId: z.number().int().positive(), items: z.array(z.object({ menuItemId: z.number().int().positive(), quantity: z.number().int().min(1).max(99) })).min(1).max(50), fulfillment: z.enum(["delivery", "pickup"]), promoCode: z.string().trim().max(64).optional() }))
      .query(async ({ ctx, input }) => {
        try { return await previewCustomerOrder(ctx.user.id, input); }
        catch (error) { const code = error instanceof Error ? error.message : ""; const messages: Record<string, string> = { ONE_RESTAURANT_ONLY: "В одном заказе можно оформить блюда только из одного заведения.", PROMO_NOT_FOUND: "Промокод не найден для этого заведения.", PROMO_EXPIRED: "Промокод ещё не действует или уже истёк.", PROMO_USAGE_LIMIT: "Лимит использований промокода исчерпан.", PROMO_USER_LIMIT: "Вы уже использовали этот промокод максимальное число раз.", PROMO_MIN_ORDER_NOT_REACHED: "Минимальная сумма заказа для промокода ещё не достигнута." }; if (messages[code]) throw new TRPCError({ code: "BAD_REQUEST", message: messages[code] }); throw new TRPCError({ code: "BAD_REQUEST", message: "Не удалось пересчитать цены заказа." }); }
      }),
    create: protectedProcedure
      .input(z.object({ restaurantId: z.number().int().positive(), items: z.array(z.object({ menuItemId: z.number().int().positive(), quantity: z.number().int().min(1).max(99) })).min(1).max(50), fulfillment: z.enum(["delivery", "pickup"]), paymentMethod: z.enum(["cash", "card_on_delivery"]), idempotencyKey: z.string().uuid(), address: z.string().trim().min(5).max(400), contactPhone: z.string().trim().regex(/^\+7\d{10}$/, "Укажите корректный номер телефона в формате +7XXXXXXXXXX"), customerComment: z.string().trim().max(1000).optional(), promoCode: z.string().trim().max(64).optional() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await createCustomerOrder(ctx.user.id, input);
        } catch (error) {
          if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заведение больше недоступно." });
          if (error instanceof Error && error.message === "ONE_RESTAURANT_ONLY") throw new TRPCError({ code: "BAD_REQUEST", message: "В одном заказе можно оформить блюда только из одного заведения." });
          if (error instanceof Error && (error.message === "MENU_ITEMS_UNAVAILABLE" || error.message === "INVALID_ORDER_ITEMS")) throw new TRPCError({ code: "BAD_REQUEST", message: "Некоторые блюда недоступны. Обновите меню и попробуйте снова." });
          if (error instanceof Error && error.message === "IDEMPOTENCY_KEY_CONFLICT") throw new TRPCError({ code: "CONFLICT", message: "Ключ повторной отправки уже связан с другим пользователем." });
          if (error instanceof Error && error.message === "INVALID_CONTACT_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Укажите корректный номер телефона для связи." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось оформить заказ." });
        }
      }),
  }),

  payments: router({
    availability: publicProcedure.query(() => ({ enabled: paymentConfig.enabled, provider: paymentConfig.enabled ? paymentConfig.provider : null })),
    createIntent: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), idempotencyKey: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      try { return await createCustomerPaymentIntent(ctx.user.id, input.orderId, input.idempotencyKey); }
      catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "PAYMENTS_DISABLED" || code === "PAYMENT_PROVIDER_NOT_CONFIGURED") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Онлайн-оплата пока недоступна." });
        if (code === "ORDER_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден." });
        if (code === "PAYMENT_IDEMPOTENCY_CONFLICT") throw new TRPCError({ code: "CONFLICT", message: "Ключ повторной оплаты уже связан с другим заказом." });
        throw new TRPCError({ code: "BAD_REQUEST", message: "Не удалось создать платёж." });
      }
    }),
    status: protectedProcedure.input(z.object({ orderId: z.number().int().positive() })).query(async ({ ctx, input }) => {
      try { return await getCustomerPaymentStatus(ctx.user.id, input.orderId); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден." }); }
    }),
  }),

  push: router({
    register: protectedProcedure.input(z.object({ token: z.string().trim().min(10).max(512), platform: z.enum(["ios", "android", "web"]) })).mutation(async ({ ctx, input }) => {
      try { return await registerPushToken(ctx.user.id, input.token, input.platform); }
      catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось включить push-уведомления." }); }
    }),
    unregister: protectedProcedure.input(z.object({ token: z.string().trim().min(10).max(512) })).mutation(async ({ ctx, input }) => {
      try { return await deactivatePushToken(ctx.user.id, input.token); }
      catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось отключить push-уведомления." }); }
    }),
  }),

  driver: router({
    profile: protectedProcedure.query(async ({ ctx }) => {
      try { return await getDriverProfile(ctx.user.id); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Профиль курьера не найден." }); }
    }),
    register: protectedProcedure.input(z.object({ displayName: z.string().trim().min(2).max(120), phone: z.string().trim().min(7).max(32), vehicle: z.string().trim().max(120).optional() })).mutation(async ({ ctx, input }) => {
      try { return await registerDeliveryDriver(ctx.user.id, input); }
      catch (error) {
        if (error instanceof Error && error.message === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите российский номер в формате +7XXXXXXXXXX." });
        if (error instanceof Error && error.message === "TEAM_PHONE_MISMATCH") throw new TRPCError({ code: "FORBIDDEN", message: "Номер должен совпадать с подтверждённым телефоном вашего аккаунта." });
        if (error instanceof Error && error.message === "TEAM_PHONE_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "Сначала подтвердите телефон аккаунта." });
        if (error instanceof Error && error.message === "DRIVER_BUSY_PROFILE_LOCKED") throw new TRPCError({ code: "CONFLICT", message: "Профиль нельзя менять во время активной доставки." });
        if (error instanceof Error && error.message === "DRIVER_SUSPENDED") throw new TRPCError({ code: "FORBIDDEN", message: "Профиль курьера заблокирован заведением." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить профиль курьера." });
      }
    }),
    setAvailability: protectedProcedure.input(z.object({ status: z.enum(["available", "offline"]) })).mutation(async ({ ctx, input }) => {
      try { return await setDriverAvailability(ctx.user.id, input.status); }
      catch (error) {
        if (error instanceof Error && error.message === "COURIER_HAS_ACTIVE_ORDER") throw new TRPCError({ code: "CONFLICT", message: "Завершите активную доставку перед сменой доступности." });
        if (error instanceof Error && error.message === "DRIVER_SUSPENDED") throw new TRPCError({ code: "FORBIDDEN", message: "Доступность изменять нельзя: профиль заблокирован." });
        throw new TRPCError({ code: "NOT_FOUND", message: "Профиль курьера не найден." });
      }
    }),
    assignments: protectedProcedure.query(async ({ ctx }) => {
      try { return await listDriverAssignments(ctx.user.id); }
      catch { throw new TRPCError({ code: "FORBIDDEN", message: "Профиль курьера не найден." }); }
    }),
    updateStatus: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), status: z.enum(["accepted", "picked_up", "delivered"]) })).mutation(async ({ ctx, input }) => {
      try { return await updateDriverAssignmentStatus(ctx.user.id, input.orderId, input.status); }
      catch (error) {
        if (error instanceof Error && error.message === "ORDER_NOT_HANDED_OFF") throw new TRPCError({ code: "CONFLICT", message: "Сначала заведение должно отметить передачу заказа курьеру." });
        if (error instanceof Error && error.message === "INVALID_DRIVER_TRANSITION") throw new TRPCError({ code: "CONFLICT", message: "Этот статус курьера сейчас недоступен." });
        throw new TRPCError({ code: "FORBIDDEN", message: "Заказ не назначен этому курьеру." });
      }
    }),
    location: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), latitudeE6: z.number().int().min(-90000000).max(90000000), longitudeE6: z.number().int().min(-180000000).max(180000000), accuracyCm: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => {
      try { return await updateDriverLocation(ctx.user.id, input); }
      catch { throw new TRPCError({ code: "FORBIDDEN", message: "Нет активной доставки для передачи координат." }); }
    }),
  }),

  restaurantOwner: router({
    dashboard: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await getRestaurantOwnerDashboard(ctx.user.id);
      } catch (error) {
        if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") {
          throw new TRPCError({ code: "FORBIDDEN", message: "У вас нет одобренного заведения владельца." });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить кабинет заведения." });
      }
    }),
    summary: protectedProcedure.query(async ({ ctx }) => {
      try { return await getRestaurantOwnerSummary(ctx.user.id); }
      catch (error) { if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к сводке заведения." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить сводку." }); }
    }),
    financials: protectedProcedure.query(async ({ ctx }) => {
      try { return { commissionRateBps: ledgerCommissionRateBps(), ...(await getRestaurantFinancialSummary(ctx.user.id)) }; }
      catch (error) { if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к финансам заведения." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить финансовую сводку." }); }
    }),
    team: protectedProcedure.query(async ({ ctx }) => {
      try { return await listOwnerTeam(ctx.user.id); }
      catch { throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к команде заведения." }); }
    }),
    addAdministrator: protectedProcedure.input(z.object({ phone: z.string().trim().min(7).max(32) })).mutation(async ({ ctx, input }) => {
      try { return await addOwnerAdministrator(ctx.user.id, input.phone); }
      catch (error) {
        if (error instanceof Error && error.message === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите российский номер в формате +7XXXXXXXXXX." });
        if (error instanceof Error && error.message === "TEAM_USER_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Аккаунт с таким подтверждённым номером не найден." });
        if (error instanceof Error && error.message === "TEAM_PHONE_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "У аккаунта не подтверждён номер телефона." });
        if (error instanceof Error && error.message === "TEAM_ACCOUNT_ROLE_PROTECTED") throw new TRPCError({ code: "CONFLICT", message: "Нельзя назначить администратора платформы сотрудником заведения." });
        if (error instanceof Error && error.message === "TEAM_MEMBER_ALREADY_EXISTS") throw new TRPCError({ code: "CONFLICT", message: "Этот пользователь уже администратор заведения." });
        if (error instanceof Error && error.message === "TEAM_ROLE_CONFLICT") throw new TRPCError({ code: "CONFLICT", message: "У пользователя уже есть другая роль в этом заведении." });
        if (error instanceof Error && error.message === "RESTAURANT_OWNER_REQUIRED") throw new TRPCError({ code: "FORBIDDEN", message: "Добавлять администраторов может только владелец заведения." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось добавить администратора." });
      }
    }),
    deleteAdministrator: protectedProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await deleteOwnerAdministrator(ctx.user.id, input.userId); }
      catch (error) {
        if (error instanceof Error && error.message === "TEAM_ADMIN_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Администратор не найден в этом заведении." });
        if (error instanceof Error && error.message === "RESTAURANT_OWNER_REQUIRED") throw new TRPCError({ code: "FORBIDDEN", message: "Изменять состав команды может только владелец заведения." });
        throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к команде этого заведения." });
      }
    }),
    couriers: protectedProcedure.query(async ({ ctx }) => {
      try { return await listOwnerCouriers(ctx.user.id); }
      catch { throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к курьерам заведения." }); }
    }),
    addCourier: protectedProcedure.input(z.object({ phone: z.string().trim().min(7).max(32), displayName: z.string().trim().min(2).max(120), vehicle: z.string().trim().max(120).optional() })).mutation(async ({ ctx, input }) => {
      try { return await addOwnerCourier(ctx.user.id, input); }
      catch (error) {
        if (error instanceof Error && error.message === "INVALID_PHONE") throw new TRPCError({ code: "BAD_REQUEST", message: "Введите российский номер в формате +7XXXXXXXXXX." });
        if (error instanceof Error && error.message === "TEAM_USER_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Зарегистрированный аккаунт с таким телефоном не найден." });
        if (error instanceof Error && error.message === "TEAM_PHONE_NOT_VERIFIED") throw new TRPCError({ code: "FORBIDDEN", message: "У аккаунта курьера не подтверждён телефон." });
        if (error instanceof Error && error.message === "TEAM_ACCOUNT_ROLE_PROTECTED") throw new TRPCError({ code: "CONFLICT", message: "Нельзя назначить платформенного администратора курьером заведения." });
        if (error instanceof Error && error.message === "TEAM_MEMBER_ALREADY_EXISTS") throw new TRPCError({ code: "CONFLICT", message: "Этот пользователь уже состоит в команде заведения." });
        if (error instanceof Error && error.message === "TEAM_ROLE_CONFLICT") throw new TRPCError({ code: "CONFLICT", message: "У пользователя уже есть другая роль в этом заведении." });
        if (error instanceof Error && error.message === "COURIER_ASSIGNED_ELSEWHERE") throw new TRPCError({ code: "CONFLICT", message: "Курьер уже связан с другим заведением." });
        if (error instanceof Error && error.message === "DRIVER_BUSY_PROFILE_LOCKED") throw new TRPCError({ code: "CONFLICT", message: "Профиль курьера нельзя редактировать во время активной доставки." });
        if (error instanceof Error && error.message === "DRIVER_SUSPENDED") throw new TRPCError({ code: "FORBIDDEN", message: "Профиль курьера заблокирован." });
        if (error instanceof Error && error.message === "RESTAURANT_OWNER_REQUIRED") throw new TRPCError({ code: "FORBIDDEN", message: "Добавлять курьеров может только владелец заведения." });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось добавить курьера." });
      }
    }),
    updateCourier: protectedProcedure.input(z.object({ id: z.number().int().positive(), phone: z.string().trim().min(7).max(32), displayName: z.string().trim().min(2).max(120), vehicle: z.string().trim().max(120).optional() })).mutation(async ({ ctx, input }) => {
      try { const { id, ...courier } = input; return await updateOwnerCourier(ctx.user.id, id, courier); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Курьер не найден в вашем заведении." }); }
    }),
    setCourierStatus: protectedProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["available", "offline", "suspended"]) })).mutation(async ({ ctx, input }) => {
      try { return await setOwnerCourierStatus(ctx.user.id, input.id, input.status); }
      catch { throw new TRPCError({ code: "NOT_FOUND", message: "Курьер не найден в вашем заведении." }); }
    }),
    deleteCourier: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await deleteOwnerCourier(ctx.user.id, input.id); }
      catch (error) { if (error instanceof Error && error.message === "COURIER_HAS_ACTIVE_ORDER") throw new TRPCError({ code: "CONFLICT", message: "Нельзя удалить курьера с активной доставкой." }); throw new TRPCError({ code: "NOT_FOUND", message: "Курьер не найден в вашем заведении." }); }
    }),
    drivers: protectedProcedure.query(async ({ ctx }) => {
      try { return await listOwnerDrivers(ctx.user.id); }
      catch { throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к курьерам заведения." }); }
    }),
    assignDriver: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), driverId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await assignDriverToOrder(ctx.user.id, input.orderId, input.driverId); }
      catch (error) { if (error instanceof Error && error.message === "ORDER_NOT_READY") throw new TRPCError({ code: "CONFLICT", message: "Курьера можно назначить только на готовый заказ." }); if (error instanceof Error && error.message === "ORDER_NOT_DELIVERY") throw new TRPCError({ code: "BAD_REQUEST", message: "Курьер назначается только на заказ с доставкой." }); if (error instanceof Error && error.message === "DRIVER_NOT_AVAILABLE") throw new TRPCError({ code: "BAD_REQUEST", message: "Курьер недоступен." }); if (error instanceof Error && error.message === "DRIVER_ALREADY_ASSIGNED") throw new TRPCError({ code: "CONFLICT", message: "К этому заказу уже привязан курьер." }); throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к заказу или заведению." }); }
    }),
    transferDriver: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), driverId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await transferDriverToOrder(ctx.user.id, input.orderId, input.driverId); }
      catch (error) {
        if (error instanceof Error && error.message === "ORDER_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден в этом заведении." });
        if (error instanceof Error && error.message === "DRIVER_NOT_AVAILABLE") throw new TRPCError({ code: "BAD_REQUEST", message: "Новый курьер недоступен." });
        if (error instanceof Error && error.message === "SAME_DRIVER") throw new TRPCError({ code: "BAD_REQUEST", message: "Выберите другого курьера для передачи заказа." });
        if (error instanceof Error && error.message === "ORDER_NOT_TRANSFERABLE") throw new TRPCError({ code: "CONFLICT", message: "Передать заказ можно только до отметки «Передан курьеру»." });
        throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к заказу или заведению." });
      }
    }),
    orders: protectedProcedure.query(async ({ ctx }) => {
      try { return await listRestaurantOwnerOrders(ctx.user.id); }
      catch (error) { if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к заказам заведения." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить заказы." }); }
    }),
    notifications: protectedProcedure.query(async ({ ctx }) => {
      try { return await listOwnerNotifications(ctx.user.id); }
      catch (error) { if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к уведомлениям заведения." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось загрузить уведомления." }); }
    }),
    markNotificationRead: protectedProcedure.input(z.object({ notificationId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await markOwnerNotificationRead(ctx.user.id, input.notificationId); }
      catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось отметить уведомление." }); }
    }),
    updateOrderStatus: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), status: z.enum(["restaurant_confirmed", "restaurant_rejected", "preparing", "ready", "handed_to_courier", "completed"]), reason: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
      try { return await updateOwnerOrderStatus(ctx.user.id, input.orderId, input.status, input.reason); }
      catch (error) { if (error instanceof Error && error.message === "ORDER_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Заказ не найден в вашем заведении." }); if (error instanceof Error && error.message === "COURIER_MUST_ACCEPT_FIRST") throw new TRPCError({ code: "CONFLICT", message: "Курьер должен принять назначенный заказ до передачи." }); if (error instanceof Error && error.message === "INVALID_ORDER_TRANSITION") throw new TRPCError({ code: "CONFLICT", message: "Этот переход статуса сейчас недоступен." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить статус заказа." }); }
    }),
    createCategory: protectedProcedure
      .input(z.object({ name: z.string().trim().min(2).max(120) }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await createOwnerMenuCategory(ctx.user.id, input.name);
        } catch (error) {
          if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к одобренному заведению." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось создать категорию." });
        }
      }),
    updateCategory: protectedProcedure.input(z.object({ id: z.number().int().positive(), name: z.string().trim().min(2).max(120) })).mutation(async ({ ctx, input }) => {
      try { return await updateOwnerMenuCategory(ctx.user.id, input.id, input.name); }
      catch (error) { if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Категория не найдена." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить категорию." }); }
    }),
    deleteCategory: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await deleteOwnerMenuCategory(ctx.user.id, input.id); }
      catch (error) { if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_EMPTY") throw new TRPCError({ code: "CONFLICT", message: "Сначала переместите или удалите блюда из этой категории." }); if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Категория не найдена." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось удалить категорию." }); }
    }),
    createItem: protectedProcedure
      .input(z.object({ categoryId: z.number().int().positive(), name: z.string().trim().min(2, "Укажите название блюда.").max(160), description: z.string().trim().max(2000).optional(), priceKopecks: z.number().int().positive().max(100000000), portionLabel: z.string().trim().max(32).optional(), prepMinutes: z.number().int().min(1).max(1440), imageUrl: z.string().url().max(500).optional() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await createOwnerMenuItem(ctx.user.id, input);
        } catch (error) {
          if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к одобренному заведению." });
          if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") throw new TRPCError({ code: "BAD_REQUEST", message: "Категория не принадлежит вашему заведению." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось создать блюдо." });
        }
      }),
    updateItem: protectedProcedure.input(z.object({ id: z.number().int().positive(), categoryId: z.number().int().positive(), name: z.string().trim().min(2).max(160), description: z.string().trim().max(2000).optional(), priceKopecks: z.number().int().positive().max(100000000), portionLabel: z.string().trim().max(32).optional(), prepMinutes: z.number().int().min(1).max(1440) })).mutation(async ({ ctx, input }) => {
      try { const { id, ...item } = input; return await updateOwnerMenuItem(ctx.user.id, id, item); }
      catch (error) { if (error instanceof Error && error.message === "MENU_CATEGORY_NOT_FOUND") throw new TRPCError({ code: "BAD_REQUEST", message: "Категория не принадлежит вашему заведению." }); if (error instanceof Error && error.message === "MENU_ITEM_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Блюдо не найдено." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить блюдо." }); }
    }),
    deleteItem: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      try { return await deleteOwnerMenuItem(ctx.user.id, input.id); }
      catch (error) { if (error instanceof Error && error.message === "MENU_ITEM_NOT_FOUND") throw new TRPCError({ code: "NOT_FOUND", message: "Блюдо не найдено." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось удалить блюдо." }); }
    }),
    saveDiscount: protectedProcedure.input(z.object({ id: z.number().int().positive().optional(), menuItemId: z.number().int().positive().optional(), categoryId: z.number().int().positive().optional(), discountType: z.enum(["percent", "fixed"]), value: z.number().int().positive(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), isActive: z.boolean() })).mutation(async ({ ctx, input }) => { try { return await saveOwnerDiscount(ctx.user.id, input); } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "DISCOUNT_TARGET_REQUIRED") throw new TRPCError({ code: "BAD_REQUEST", message: "Выберите блюдо или категорию." }); if (code === "INVALID_DISCOUNT") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте размер скидки." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить скидку." }); } }),
    deleteDiscount: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { return await deleteOwnerDiscount(ctx.user.id, input.id); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "Скидка не найдена." }); } }),
    savePromoCode: protectedProcedure.input(z.object({ id: z.number().int().positive().optional(), code: z.string().trim().min(3).max(64), discountType: z.enum(["percent", "fixed"]), value: z.number().int().positive(), minOrderKopecks: z.number().int().min(0), usageLimit: z.number().int().positive().optional(), usagePerUserLimit: z.number().int().positive().optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), isActive: z.boolean() })).mutation(async ({ ctx, input }) => { try { return await saveOwnerPromoCode(ctx.user.id, input); } catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "PROMO_DUPLICATE") throw new TRPCError({ code: "CONFLICT", message: "Такой промокод уже есть у этого заведения." }); if (code === "INVALID_PROMO_CODE") throw new TRPCError({ code: "BAD_REQUEST", message: "Код: минимум 3 символа, только буквы, цифры, _ или -." }); if (code === "INVALID_DISCOUNT") throw new TRPCError({ code: "BAD_REQUEST", message: "Проверьте размер скидки." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить промокод." }); } }),
    deletePromoCode: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => { try { return await deleteOwnerPromoCode(ctx.user.id, input.id); } catch { throw new TRPCError({ code: "NOT_FOUND", message: "Промокод не найден." }); } }),
    updateProfile: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(160), address: z.string().trim().min(2).max(240), phone: z.string().trim().min(3).max(32), description: z.string().trim().max(5000).optional(), deliveryConditions: z.string().trim().max(5000).optional(), deliveryFeeKopecks: z.number().int().min(0).max(1000000), freeDeliveryThresholdKopecks: z.number().int().min(1).max(100000000).nullable().optional() })).mutation(async ({ ctx, input }) => {
      try { return await updateOwnerRestaurantProfile(ctx.user.id, input); }
      catch (error) { if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к заведению." }); throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить данные заведения." }); }
    }),
    uploadImage: protectedProcedure.input(z.object({ kind: z.enum(["item", "logo", "cover"]), targetId: z.number().int().positive().optional(), data: z.string().max(9000000), contentType: z.enum(["image/jpeg", "image/png", "image/webp"]) })).mutation(async ({ ctx, input }) => {
      try { return await uploadOwnerRestaurantImage(ctx.user.id, input); }
      catch (error) { const code = error instanceof Error ? error.message : ""; if (code === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к заведению." }); if (code === "IMAGE_TOO_LARGE") throw new TRPCError({ code: "BAD_REQUEST", message: "Файл слишком большой. Максимум 6 МБ." }); throw new TRPCError({ code: "BAD_REQUEST", message: "Не удалось загрузить изображение." }); }
    }),
    setAvailability: protectedProcedure
      .input(z.object({ itemId: z.number().int().positive(), available: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await setOwnerMenuItemAvailability(ctx.user.id, input.itemId, input.available);
        } catch (error) {
          if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к одобренному заведению." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось изменить доступность блюда." });
        }
      }),
    upsertHours: protectedProcedure
      .input(z.object({ dayOfWeek: z.number().int().min(0).max(6), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), isClosed: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await upsertOwnerHours(ctx.user.id, input);
        } catch (error) {
          if (error instanceof Error && error.message === "OWNER_RESTAURANT_NOT_FOUND") throw new TRPCError({ code: "FORBIDDEN", message: "Нет доступа к одобренному заведению." });
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось сохранить график." });
        }
      }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
