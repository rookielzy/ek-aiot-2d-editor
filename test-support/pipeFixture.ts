export function pipeResponse(list: boolean) {
  return ["pump", "meter"].map((deviceId, i) =>
    list
      ? { deviceId, deviceName: i ? "Meter" : "Pump" }
      : {
          deviceId,
          runningStatus: 1,
          runningStatusEnum: [
            { value: 1, desc: "Running" },
            { value: 0, desc: "Off" },
          ],
          data: [
            { key: "flow", desc: "Flow", valueType: "number", value: 42, unit: "L/s" },
            { key: "on", desc: "Switch", valueType: "boolean", value: true },
          ],
        },
  );
}
