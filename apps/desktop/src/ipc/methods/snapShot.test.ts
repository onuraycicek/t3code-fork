import type { DesktopSnapShotId } from "@t3tools/contracts/ipc";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Electron from "electron";

import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as ElectronDialog from "../../electron/ElectronDialog.ts";
import * as DesktopSnapShot from "../../snapShot/DesktopSnapShot.ts";
import * as DesktopWindow from "../../window/DesktopWindow.ts";
import {
  acknowledgeSnapShot,
  listPendingSnapShots,
  previewSnapShotConfig,
  applySnapShotConfig,
} from "./snapShot.ts";

describe("window capture IPC", () => {
  const configPreview = {
    id: "12345678-1234-1234-1234-123456789abc",
    path: "/config/niri/config.kdl",
    resolvedPath: "/config/niri/config.kdl",
    before: "binds {}\n",
    after: "binds {\n}\n",
    shortcut: "Ctrl+Shift+2",
    operation: "install" as const,
  };
  it.effect("requires a trusted renderer for both config read and write approval", () => {
    const calls: string[] = [];
    return Effect.gen(function* () {
      const request = { operation: "install" as const, chooseFile: false };
      const untrustedRead = yield* Effect.exit(
        previewSnapShotConfig.handler(request, { sender: { id: 8 } }),
      );
      const untrustedWrite = yield* Effect.exit(
        applySnapShotConfig.handler(configPreview.id, { sender: { id: 8 } }),
      );
      assert(Exit.isFailure(untrustedRead));
      assert(Exit.isFailure(untrustedWrite));
      assert.deepEqual(calls, []);
      yield* previewSnapShotConfig.handler(request, { sender: { id: 7 } });
      assert.deepEqual(calls, ["read"]);
      yield* applySnapShotConfig.handler(configPreview.id, { sender: { id: 7 } });
      assert.deepEqual(calls, ["read", configPreview.id]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(ElectronWindow.ElectronWindow, {
            appWindowFor: (sender) =>
              Effect.succeed(
                sender.id === 7
                  ? Option.some({ webContents: { id: 7 } } as Electron.BrowserWindow)
                  : Option.none(),
              ),
          } as ElectronWindow.ElectronWindow["Service"]),
          Layer.succeed(DesktopSnapShot.DesktopSnapShot, {
            previewConfig: () =>
              Effect.sync(() => {
                calls.push("read");
                return configPreview;
              }),
            applyConfig: (id: string) =>
              Effect.sync(() => {
                calls.push(id);
                return { backupPath: null, warning: null };
              }),
          } as unknown as DesktopSnapShot.DesktopSnapShot["Service"]),
          Layer.succeed(
            ElectronDialog.ElectronDialog,
            {} as ElectronDialog.ElectronDialog["Service"],
          ),
        ),
      ),
    );
  });

  it.effect("lists another window's capture only once that window acknowledges it", () => {
    const first = { webContents: { id: 1 } } as Electron.BrowserWindow;
    const second = { webContents: { id: 2 } } as Electron.BrowserWindow;
    const ownedByFirst = "aaaaaaaa-0000-0000-0000-000000000001" as DesktopSnapShotId;
    const unowned = "bbbbbbbb-0000-0000-0000-000000000002" as DesktopSnapShotId;
    const owners = new Map<string, Electron.BrowserWindow>([[ownedByFirst, first]]);
    const pendingCapture = (id: DesktopSnapShotId) => ({
      id,
      name: "capture.png",
      mimeType: "image/png" as const,
      sizeBytes: 1,
      source: {
        kind: "snap-shot" as const,
        capturedAt: "2026-01-01T00:00:00.000Z",
        appName: "Editor",
        windowTitle: "main.ts",
      },
    });
    const pending = [pendingCapture(ownedByFirst), pendingCapture(unowned)];
    const listedIds = (senderId: number) =>
      Effect.map(listPendingSnapShots.handler(undefined, { sender: { id: senderId } }), (items) =>
        (items as ReadonlyArray<{ readonly id: string }>).map((item) => item.id),
      );
    return Effect.gen(function* () {
      assert.deepEqual(yield* listedIds(2), [unowned]);
      assert.deepEqual(yield* listedIds(1), [ownedByFirst, unowned]);
      yield* acknowledgeSnapShot.handler(ownedByFirst, { sender: { id: 1 } });
      assert.deepEqual(yield* listedIds(2), [ownedByFirst, unowned]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(ElectronWindow.ElectronWindow, {
            appWindowFor: (sender: { readonly id: number }) =>
              Effect.succeedSome(sender.id === 1 ? first : second),
          } as unknown as ElectronWindow.ElectronWindow["Service"]),
          Layer.succeed(DesktopWindow.DesktopWindow, {
            snapShotOwner: (id: string) =>
              Effect.succeed(Option.fromNullishOr(owners.get(id) ?? null)),
            releaseSnapShot: (id: string) => Effect.sync(() => void owners.delete(id)),
          } as unknown as DesktopWindow.DesktopWindow["Service"]),
          Layer.succeed(DesktopSnapShot.DesktopSnapShot, {
            listPending: Effect.succeed(pending),
            acknowledge: () => Effect.void,
          } as unknown as DesktopSnapShot.DesktopSnapShot["Service"]),
        ),
      ),
    );
  });
});
