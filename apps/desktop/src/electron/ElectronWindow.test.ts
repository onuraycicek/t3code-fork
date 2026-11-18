import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Electron from "electron";
import { beforeEach, vi } from "vite-plus/test";

const {
  activateWindowsForegroundMock,
  appFocusMock,
  browserWindowMock,
  foregroundWindowMock,
  getAllWindowsMock,
  getFocusedWindowMock,
  loadWindowsForegroundApiMock,
  shellHostedForegroundMock,
  startWindowsForegroundFocusThreadMock,
  windowsForegroundFocusMock,
  windowsForegroundPrepareMock,
  windowsForegroundCloseMock,
} = vi.hoisted(() => ({
  activateWindowsForegroundMock: vi.fn(),
  appFocusMock: vi.fn(),
  browserWindowMock: vi.fn(function BrowserWindowMock() {}),
  foregroundWindowMock: vi.fn<() => bigint>(),
  getAllWindowsMock: vi.fn(),
  getFocusedWindowMock: vi.fn(),
  loadWindowsForegroundApiMock: vi.fn<() => Promise<{ getForegroundWindow: () => bigint }>>(),
  shellHostedForegroundMock: vi.fn(),
  startWindowsForegroundFocusThreadMock: vi.fn(),
  windowsForegroundFocusMock: vi.fn(),
  windowsForegroundPrepareMock: vi.fn(),
  windowsForegroundCloseMock: vi.fn(),
}));

vi.mock("./WindowsForeground.ts", () => ({
  activateWindowsForeground: activateWindowsForegroundMock,
  isWindowsShellHostedForeground: shellHostedForegroundMock,
  loadWindowsForegroundApi: loadWindowsForegroundApiMock,
}));

vi.mock("./WindowsForegroundFocusThread.ts", () => ({
  startWindowsForegroundFocusThread: startWindowsForegroundFocusThreadMock,
}));

vi.mock("electron", () => ({
  app: {
    focus: appFocusMock,
  },
  BrowserWindow: Object.assign(browserWindowMock, {
    getAllWindows: getAllWindowsMock,
    getFocusedWindow: getFocusedWindowMock,
  }),
  screen: {
    // A 200% display, so the focus target must carry converted bounds.
    dipToScreenRect: (_window: unknown, rect: Electron.Rectangle) => ({
      x: rect.x * 2,
      y: rect.y * 2,
      width: rect.width * 2,
      height: rect.height * 2,
    }),
  },
}));

import * as ElectronWindow from "./ElectronWindow.ts";

const layerTestFor = (platform: NodeJS.Platform) =>
  ElectronWindow.layer.pipe(Layer.provide(Layer.succeed(HostProcess.Platform, platform)));

const layerTest = layerTestFor("linux");

describe("ElectronWindow", () => {
  beforeEach(() => {
    activateWindowsForegroundMock.mockReset().mockResolvedValue(undefined);
    appFocusMock.mockReset();
    browserWindowMock.mockReset();
    foregroundWindowMock.mockReset().mockReturnValue(0n);
    getAllWindowsMock.mockReset();
    getFocusedWindowMock.mockReset();
    loadWindowsForegroundApiMock
      .mockReset()
      .mockImplementation(() => Promise.resolve({ getForegroundWindow: foregroundWindowMock }));
    shellHostedForegroundMock.mockReset().mockResolvedValue(false);
    startWindowsForegroundFocusThreadMock.mockReset().mockReturnValue({
      prepare: windowsForegroundPrepareMock,
      focus: windowsForegroundFocusMock,
      close: windowsForegroundCloseMock,
    });
    windowsForegroundFocusMock.mockReset().mockResolvedValue(false);
    windowsForegroundPrepareMock.mockReset().mockResolvedValue(false);
    windowsForegroundCloseMock.mockReset();
  });

  it.effect("follows focus across app windows and falls back once they close", () =>
    Effect.gen(function* () {
      const makeAppWindow = (id: number) => {
        const listeners = new Map<string, () => void>();
        let destroyed = false;
        const listen = (event: string, listener: () => void) => void listeners.set(event, listener);
        const window = {
          id,
          webContents: { id: id * 10 },
          isDestroyed: () => destroyed,
          on: listen,
          once: listen,
        } as unknown as Electron.BrowserWindow;
        const close = () => {
          destroyed = true;
          listeners.get("closed")?.();
        };
        return { window, focus: () => listeners.get("focus")?.(), close };
      };
      const electronWindow = yield* ElectronWindow.ElectronWindow;
      const primary = makeAppWindow(1);
      const second = makeAppWindow(2);
      const third = makeAppWindow(3);
      const popup = { isDestroyed: () => false } as unknown as Electron.BrowserWindow;
      yield* electronWindow.registerAppWindow(primary.window, { primary: true });
      yield* electronWindow.registerAppWindow(second.window, { primary: false });
      yield* electronWindow.registerAppWindow(third.window, { primary: false });
      const current = () => Effect.map(electronWindow.currentAppWindow, Option.getOrNull);

      getFocusedWindowMock.mockReturnValue(popup);
      assert.strictEqual(yield* current(), primary.window);
      second.focus();
      assert.strictEqual(yield* current(), second.window);
      getFocusedWindowMock.mockReturnValue(third.window);
      assert.strictEqual(yield* current(), third.window);

      getFocusedWindowMock.mockReturnValue(popup);
      second.close();
      assert.strictEqual(yield* current(), primary.window);
      primary.close();
      assert.strictEqual(yield* current(), third.window);
      assert.isTrue(Option.isNone(yield* electronWindow.primary));
      assert.deepEqual(yield* electronWindow.appWindows, [third.window]);
      assert.strictEqual(
        Option.getOrNull(yield* electronWindow.appWindowFor({ id: 30 })),
        third.window,
      );
      assert.isTrue(Option.isNone(yield* electronWindow.appWindowFor({ id: 20 })));
      third.close();
      assert.isNull(yield* current());
    }).pipe(Effect.provide(layerTest)),
  );
});
