export function measurementResponse(list: boolean) {
  return ["old", "new"].map((deviceId, index) =>
    list
      ? { deviceId, deviceName: "Pump " + deviceId }
      : {
          deviceId,
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            { key: "flow", desc: "Flow", valueType: "number", value: index + 10, unit: "L/s" },
            index
              ? { key: "speed", desc: "Speed", valueType: "number", value: null, unit: "rpm" }
              : { key: " temp ", desc: "Temp", valueType: "number", value: 12, unit: "°C" },
          ],
        },
  );
}
