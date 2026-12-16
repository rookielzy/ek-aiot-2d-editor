import {
  computed,
  onScopeDispose,
  readonly,
  ref,
  shallowReactive,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import type { DataDeviceRealtimeState, EditorDataService } from "@ek-aiot/2d-editor-core";

export interface DeviceRealtimeSubscriptionsResult {
  readonly states: ReadonlyMap<string, DataDeviceRealtimeState>;
  readonly version: Readonly<Ref<number>>;
}

export function useDeviceRealtimeSubscriptions(
  service: MaybeRefOrGetter<EditorDataService | null | undefined>,
  connectionIds: MaybeRefOrGetter<readonly string[]>,
): DeviceRealtimeSubscriptionsResult {
  const states = shallowReactive(new Map<string, DataDeviceRealtimeState>());
  const version = ref(0);
  const subscriptions = new Map<string, () => void>();
  const resolvedService = computed(() => toValue(service) ?? null);
  const activeKey = computed(() => toValue(connectionIds).join("\0"));

  watch(
    [resolvedService, activeKey],
    ([currentService, idsKey], [previousService]) => {
      if (currentService !== previousService) {
        for (const unsubscribe of subscriptions.values()) {
          unsubscribe();
        }
        subscriptions.clear();
        if (states.size > 0) {
          states.clear();
          version.value += 1;
        }
      }
      if (!currentService) {
        return;
      }
      const activeIds = idsKey ? idsKey.split("\0") : [];
      const nextIds = new Set(activeIds);
      for (const [connectionId, unsubscribe] of [...subscriptions.entries()]) {
        if (!nextIds.has(connectionId)) {
          unsubscribe();
          subscriptions.delete(connectionId);
          if (states.delete(connectionId)) {
            version.value += 1;
          }
        }
      }
      for (const connectionId of activeIds) {
        if (subscriptions.has(connectionId)) {
          continue;
        }
        const unsubscribe = currentService.subscribeDeviceRealtime(connectionId, (nextState) => {
          if (states.get(connectionId) === nextState) return;
          states.set(connectionId, nextState);
          version.value += 1;
        });
        subscriptions.set(connectionId, unsubscribe);
      }
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    for (const unsubscribe of subscriptions.values()) {
      unsubscribe();
    }
    subscriptions.clear();
    states.clear();
  });

  return {
    states,
    version: readonly(version),
  };
}
