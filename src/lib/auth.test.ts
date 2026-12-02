import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "./database";
import { createAuthService } from "./auth";

describe("local account service", () => {
  let db: Database.Database;
  let now = 1_800_000_000_000;

  afterEach(() => {
    db?.close();
  });

  function auth() {
    db = new Database(":memory:");
    initializeDatabase(db);
    return createAuthService(db, () => now);
  }

  it("lists selectable usernames and registers an account", async () => {
    const service = auth();
    const registered = service.register("Mason", "mason@example.com", "123456");

    expect(registered).toMatchObject({
      username: "Mason",
      email: "mason@example.com",
    });
    expect(service.listUsers()).toEqual([registered]);
  });

  it("signs in by case-insensitive username and stores an opaque session", async () => {
    const service = auth();
    const user = service.register("Mason", "mason@example.com", "123456");
    const signedIn = service.authenticate("mAsOn", "123456");
    expect(signedIn).toEqual(user);

    const token = service.createSession(user.id);
    expect(token).not.toContain(user.id);
    expect(service.getUserForSession(token)).toEqual(user);
    service.revokeSession(token);
    expect(service.getUserForSession(token)).toBeNull();
  });

  it("rejects incorrect credentials and duplicate account identifiers", () => {
    const service = auth();
    service.register("Mason", "mason@example.com", "123456");

    expect(service.authenticate("Mason", "wrong")).toBeNull();
    expect(() => service.register("mason", "other@example.com", "123456"))
      .toThrow("That username is already registered.");
    expect(() => service.register("Other", "MASON@example.com", "123456"))
      .toThrow("That email address is already registered.");
  });

  it("admin password reset invalidates all sessions", () => {
    const service = auth();
    const user = service.register("Mason", "mason@example.com", "123456");
    const token = service.createSession(user.id);

    service.adminResetPassword("Mason", "654321");

    expect(service.getUserForSession(token)).toBeNull();
    expect(service.authenticate("Mason", "123456")).toBeNull();
    expect(service.authenticate("Mason", "654321")).toEqual(user);
  });

  it("expires sessions and enforces a login lockout window", () => {
    const service = auth();
    const user = service.register("Mason", "mason@example.com", "123456");
    const token = service.createSession(user.id);
    now += 31 * 24 * 60 * 60 * 1000;
    expect(service.getUserForSession(token)).toBeNull();

    for (let attempt = 0; attempt < 8; attempt += 1) {
      expect(service.authenticate("Mason", "wrong")).toBeNull();
    }
    expect(service.authenticate("Mason", "123456")).toBeNull();
    now += 16 * 60 * 1000;
    expect(service.authenticate("Mason", "123456")).toEqual(user);
  });
});
