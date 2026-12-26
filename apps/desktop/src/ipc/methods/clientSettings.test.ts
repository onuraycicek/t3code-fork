import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ElectronApp from "../../electron/ElectronApp.ts";
import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as DesktopClientSettings from "../../settings/DesktopClientSettings.ts";
import * as DesktopSnapShot from "../../snapShot/DesktopSnapShot.ts";
import * as DesktopTray from "../../window/DesktopTray.ts";
import { CLIENT_SETTINGS_CHANGED_CHANNEL } from "../channels.ts";
import { setClientSettings } from "./clientSettings.ts";

it.effect("tells every other app window that client settings changed", () =>
  Effect.gen(function* () {
    const notified: Array<[number, string]> = [];
    const appWindow = (id: number) =>
      ({
        webContents: { id, send: (channel: string) => void notified.push([id, channel]) },
      }) as unknown as Electron.BrowserWindow;
    yield* setClientSettings.handler(DEFAULT_CLIENT_SETTINGS, { sender: { id: 2 } }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(ElectronWindow.ElectronWindow, {
            appWindows: Effect.succeed([appWindow(1), appWindow(2), appWindow(3)]),
          } as unknown as ElectronWindow.ElectronWindow["Service"]),
          Layer.succeed(DesktopClientSettings.DesktopClientSettings, {
            set: () => Effect.void,
          } as unknown as DesktopClientSettings.DesktopClientSettings["Service"]),
          Layer.succeed(DesktopSnapShot.DesktopSnapShot, {
            configure: () => Effect.void,
          } as unknown as DesktopSnapShot.DesktopSnapShot["Service"]),
          Layer.succeed(DesktopTray.DesktopTray, {
            configure: () => Effect.void,
          } as unknown as DesktopTray.DesktopTray["Service"]),
          Layer.succeed(ElectronApp.ElectronApp, {
            preferredSystemLanguages: Effect.succeed(["en"]),
          } as unknown as ElectronApp.ElectronApp["Service"]),
        ),
      ),
    );
    assert.deepEqual(notified, [
      [1, CLIENT_SETTINGS_CHANGED_CHANNEL],
      [3, CLIENT_SETTINGS_CHANGED_CHANNEL],
    ]);
  }),
);
