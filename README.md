# SmartFactory · Factory operations

The blue control room shows six machines on an animated inspection route. Select a machine on the floor or in the inspection queue to open its 3D model. An active fault starts a guided exploded view of the affected component with its reading. Use the fullscreen control to expand the inspection, replay the reveal, or choose a part and camera angle manually. P-101 also supports thermal visualization and VR. The floor has a pause control and follows the device’s reduced-motion preference.

The P-101 planner estimates daily profit in MAD for candidate repair days with complete production forecasts. It assumes that retained output is sold at the entered price, then deducts variable production costs, the daily fixed cost and the repair cost. The repair cost is charged on its start day. The example tonne prices and costs can be edited. The recommendation selects the smallest production loss among repairs that finish before the failure deadline.

The platform opens on a factory dashboard with a selectable floor map, searchable machine directory, factory analytics and a maintenance workspace. Select a machine to open its interactive 3D model, measurements, condition summary and telemetry charts. P-101 also provides the existing full factory inspection and WebXR experience through **Full inspection & VR**.

The demonstration inventory contains two pumps, an air compressor, a mixer motor, a conveyor and an extraction fan in three areas. These additional machines, their geometry, specifications and measurements are illustrative. Only P-101 supports the existing live sensor connection. The dashboard starts with the simulated P-101 bearing-wear scenario so the maintenance workflow can be explored; sensor controls can restore nominal operation or connect a live feed.

Machine charts offer 60-second, 5-minute and 15-minute views. P-101 retains up to 15 minutes of measurements collected in the current session, with one minute of prefilled simulation history. Live connections do not fabricate earlier readings. Missing measurements stay unavailable. Export a machine's available history as CSV or print its report.

The maintenance workspace compares output loss for every candidate repair day. Select a bar or date card to inspect its hourly production forecast, shaded repair window, total covered-day output, retained production, repair loss, capacity utilization, peak output, calendar coverage and deadline margin. A production-period table shows durations, rates, forecast volumes and repair overlaps. Export all daily results as CSV or print the report. Uncovered forecast hours remain unknown; only complete repair windows finishing before the earliest failure bound can be recommended.

A local-first, interactive digital twin of a centrifugal water pump and its four-pole induction motor. The factory fills the browser window on desktop and touch devices. A WebXR headset can enter the same factory at life size. Both views share one procedural Three.js assembly, sensor catalogue and telemetry store.

The 37 kW rating, nominal 1,485 RPM, geometry, sensor locations and all simulated values are illustrative. The transcript informed the bearing inspection workflow. A maintenance team would need the installed machine’s drawings, calibration records and operating limits to commission a live installation.

## Run the download

Use Node.js 22.12 or newer. Extract the ZIP and open a terminal inside the folder containing this README.

```sh
npm start
```

Open **http://localhost:4173**. The download includes a compiled app, local fonts and controller layout. This command uses the Node standard library and works offline. If you obtained a source-only checkout, build it first.

## Edit or rebuild

```sh
npm ci
npm run dev
```

Vite prints the development address. The first dependency installation requires internet access. To verify a change and rebuild the offline application, run

```sh
npm test
npm run build
npm start
```

The frontend uses React, strict TypeScript, Vite, Tailwind CSS, Three.js, React Three Fiber, Drei and @react-three/xr. All industrial geometry is original. A metre in the model is one metre in VR.

## Inspect the machine

You start on the factory floor facing P-101. The scene fills the available window, including when browser fullscreen is unavailable. Double-click the scene to enter or leave browser fullscreen on supported devices.

| Input | Look around | Move through the factory | Inspect |
| --- | --- | --- | --- |
| Mouse | Hold the left button and drag | Scroll to walk forward or back. Hold the right button and drag to move sideways or forward and back. | Click a component or sensor label. |
| Touch | Drag with one finger | Drag with two fingers to move sideways or forward and back. | Tap a component or sensor label. |

Selecting a component or label opens its station card with the current readings, units and status. DE means drive end and NDE means non-drive end. The four initial labels follow the M1, M2, P1 and P2 bearing stations.

Open **View options** for rendering and telemetry settings. On the hosted viewer, **Project files** also gives access to the project download and the demonstration films.

- **Sensor filters** let you choose bearing, vibration, temperature, electrical or hydraulic instruments. All sensors shows all 12 stations.
- **X-ray** exposes the fan, rotor, bearings, flexible coupling, seal, shaft and six curved impeller vanes. **Exploded** separates the subassemblies and their sensors. Select **Solid** to reassemble them.
- **Thermal** maps sensor temperatures to monitored components on a 20–90 °C scale. Surface colours are estimates. Read the sensor card for the sampled temperature. Unavailable temperature channels appear grey.
- A lower pixel density can improve rendering performance. Vibration amplification scales simulated displacement by 1,350 for visibility.
- **Operating measurements** shows the most recent 60 seconds. The operating time counter is under RPM1. Energy is under CT1.

## Rehearse the bearing scenario

1. Choose **Simulate bearing wear** in the risk panel. This starts **Progressive bearing wear**, which you can also select under **View options → Telemetry source** or **Simulated condition** on the VR inspection tablet. The horizontal vibration at P1 rises while the drive speed stays near nominal.
2. Select **P1**, the pump drive-end bearing, and compare the three vibration axes, bearing temperature and acceleration. Watch the risk assessment as the signal rises.
3. Choose **Inspect in exploded view** on the risk panel to see which part raised the alert. You can also select **Exploded** in View options. Look for the P1 bearing next to the coupling. In VR, squeeze the grip to cycle to **Exploded**, follow the labeled leader and select the station with a trigger or pinch.
4. At medium or high risk, choose **Plan maintenance** to compare repair windows before the earliest estimated failure time. Choose **Back to factory** to continue inspection.
5. Select **Nominal load** to let the signal settle. **Stop simulation motor** ramps down shaft speed and circulation and gradually cools the equipment. Start simulation motor resumes the run.

The simulator advances about once per second. Slow correlated variations drive the flow, pressure, electrical current and load. Simulated traces start with one minute of locally generated history. Live mode starts with an empty history.

### Read the risk assessment

The risk panel on the desktop and the spatial risk panel in VR show the highest risk supported by fresh measurements. The source badge identifies simulation or live data. At **low** risk, all monitored inputs have valid, fresh readings below their warning thresholds. **Medium** means at least one input has reached its warning band. **High** means at least one input has exceeded its critical threshold. An incomplete set of readings can still identify a medium or high risk. When the available readings are below warning and some inputs are missing, invalid or stale, the assessment is **unknown**. Live readings expire after eight seconds.

| Measurement | Stations | Medium begins at | High begins above |
| --- | --- | ---: | ---: |
| Horizontal, vertical or axial vibration velocity RMS | M1, M2, P1, P2 | 2.8 mm/s | 4.5 mm/s |
| Bearing temperature | M1, M2, P1, P2 | 75 °C | 90 °C |
| Winding temperature | WT1 | 100 °C | 115 °C |
| Seal temperature | ST1 | 70 °C | 85 °C |

For medium and high risk, the assessment names the station and reading that set the risk level. If several readings share the highest tier, it selects the largest excursion relative to that channel’s warning-to-critical interval. Solid and Thermal views mark the housing nearest that station. Exploded and X-ray views move the highlight to the monitored end bearing, stator winding or seal assembly. For example, a P1 alert identifies the drive-end pump bearing for inspection. Distinguishing a worn race from a damaged rolling element requires further diagnosis.

In simulation, the factory risk panel displays a time range for **high P1 horizontal vibration** when an active wear scenario can project the crossing. The planner can use a projection at medium risk as well. It estimates the time until P1 reaches the demonstration’s **5.10 mm/s horizontal RMS endpoint**. The bounds account for the simulator’s vibration ripple. Once the reading reaches this endpoint, the panel shows **Threshold reached**. The model assumes the pump keeps running under the same wear scenario. **Progressive bearing wear** models late-stage deterioration over days. **Rising vibration** compresses that stage into minutes for an urgent-repair demonstration. If simulated risk is high and those conditions are missing, the panel marks the estimate unavailable.

In live mode, the viewer can display a remaining-time range supplied by an upstream model for the current high-risk reading. A sensor-only high alarm shows **Unavailable**. Calibrating the upstream prediction requires failure data from the installed equipment.

## Plan a maintenance window

When risk reaches **Medium** or **High**, choose **Plan maintenance** to open the **Maintenance planner**. For each plant date, it finds the full repair window with the least expected loss. Its deadline is the earliest lower time bound across all stations at medium or high risk. Dates and times use the **Africa/Casablanca** plant timezone.

The planner uses the plant’s rated hourly output, expected production rates over dated periods and the repair duration. For a proposed window, it adds up each period’s rate multiplied by the hours of repair falling in that period. This yields the estimated production forgone if the affected output stops for the full repair. Average capacity utilization is that volume divided by the volume possible at the rated rate over the same duration. For example, one hour at 40 tonnes/hour on a 100-tonne/hour line corresponds to 40% utilization and 40 tonnes of estimated lost output. These quantities describe a forecast. Actual plant output is measured after the shift. Converting lost output to money would require prices or contribution margins.

A recommended repair must start at or after the current time, fit within continuous production-plan coverage and finish strictly before the earliest failure bound. A gap represents unknown output, even when its adjacent periods have low rates. Enter an explicit zero-rate period for a planned shutdown. The planner recommends the date with the smallest expected loss. Earlier starts break ties. The comparison shows up to seven dates with enough coverage for a full repair and always includes the recommended date. A window labeled **Past deadline** cannot complete in time. The team can review the read-only recommendation before creating a work order.

In VR, point at **Plan maintenance** on the spatial risk card and press the trigger or pinch. Use **Earlier dates** and **Later dates** to page through the dates in the headset. **Back to factory** or A/X returns to the inspection.

The simulation supplies a seven-day Casablanca production plan with a rated capacity of 100 tonnes/hour and a two-hour repair. Weekday, Saturday and Sunday rates vary over four time bands per day. These numbers illustrate the transcript’s example of planning an intervention on a lower-capacity day. The supplied SCADA records do not specify upcoming shifts or repair durations. **Progressive bearing wear** gives the planner a multi-day horizon. Switch to the faster **Rising vibration** scenario to see why the planner can call for urgent review when a complete repair cannot fit. In live mode, every station at medium or high risk needs a matching, fresh failure estimate, even if its alarm is less severe than the one on the factory risk panel. The plant must also supply a current production plan. On desktop, **Failure forecast needed** names the stations missing a matching estimate. **Production forecast needed** means the production calendar or repair duration is unavailable. If all inputs are available and no complete repair fits, **No repair window fits before the deadline** calls for immediate maintenance review.

## Live sensor data

Open the data source settings under **View options**, choose **Live WebSocket endpoint**, enter a ws:// or wss:// address and select **Connect live feed**. The previous source is cleared. An HTTPS viewer needs wss:// for a remote gateway. Each ESP32, PLC or SCADA gateway can send its own partial update. A typical frame is

```json
{
  "machineId": "P-101",
  "source": "live",
  "timestamp": "2026-11-26T12:00:00.000Z",
  "sensors": {
    "P1": { "vibrationH": 3.12, "temperature": 48.5 },
    "PT1": { "suctionPressure": 0.8 },
    "PT2": { "dischargePressure": 4.2 },
    "FT1": { "flowRate": 150 }
  }
}
```

Use a **current acquisition timestamp** when sending this example. The example date illustrates the format. Timestamps must be ISO 8601 with a timezone. A station-level timestamp inside its object overrides the frame timestamp. An optional top-level boolean `running` gives the machine state. Otherwise the viewer uses a fresh RPM measurement.

Only finite JSON numbers and explicit nulls are accepted for measurement fields. Omitted fields keep their own timestamps. Null marks a reading unavailable. The receiver ignores unknown fields, other assets and older updates to a given channel. It accepts at most two seconds of future clock skew. After eight seconds without a fresh sample, that measurement becomes N/A. The browser reconnects with bounded exponential backoff. A disconnected feed immediately shows unavailable values.

### Supply a live time-to-failure range

An upstream prognostic model can attach a `failureForecast` to a station’s readings. This example shows the contents of `sensors.P1` in a live P-101 frame with a current acquisition timestamp. The example model name and times are illustrative.

```json
{
  "vibrationH": 4.9,
  "failureForecast": {
    "metric": "vibrationH",
    "model": "Bearing model v2",
    "minSeconds": 120,
    "maxSeconds": 300
  }
}
```

The example supplies a two-to-five-minute remaining-time range. The desktop and VR risk panels show it with the model name when P1 horizontal vibration is driving a high alarm. The maintenance planner also accepts a matching forecast for a medium alarm. A forecast for a different station or metric cannot supply that alarm’s range. Each bound is a finite number of seconds, with `0 ≤ minSeconds ≤ maxSeconds`. Use a thresholded measurement from the station and a printable model name of 1–96 characters after trimming.

The forecast inherits the station timestamp or, if absent, the frame timestamp. The viewer subtracts whole elapsed seconds from each bound, down to zero. A forecast expires after eight seconds. To keep it current, publish a fresh estimate with a new acquisition timestamp. Omitting `failureForecast` leaves the previous estimate to expire. Send `"failureForecast": null` to clear it immediately. Older or malformed entries are ignored. Disconnecting clears cached live ranges.

On the MQTT station topic `plant/P-101/P1`, put `failureForecast` beside `timestamp` and `vibrationH`. On the aggregate MQTT topic `plant/P-101/telemetry` and over a direct WebSocket connection, place it inside `sensors.P1` as shown above.

### Supply a live production plan

Send `productionPlan` at the top level of an aggregate P-101 frame over WebSocket or on the MQTT topic `plant/P-101/telemetry`. A plan-only frame uses `"sensors": {}`. The following example includes both a plan and its corresponding live high-risk signal. Replace the dates with a current publication time and the intended coverage. Refresh live measurements and the failure estimate independently as described above.

```json
{
  "machineId": "P-101",
  "source": "live",
  "timestamp": "2026-12-01T08:00:00+01:00",
  "sensors": {
    "P1": {
      "vibrationH": 4.9,
      "failureForecast": {
        "metric": "vibrationH",
        "model": "Illustrative bearing model",
        "minSeconds": 18000,
        "maxSeconds": 25200
      }
    }
  },
  "productionPlan": {
    "name": "Illustrative shift plan",
    "unit": "t",
    "ratedOutputPerHour": 100,
    "repairMinutes": 60,
    "publishedAt": "2026-12-01T08:00:00+01:00",
    "validUntil": "2026-12-01T14:00:00+01:00",
    "periods": [
      { "start": "2026-12-01T08:00:00+01:00", "end": "2026-12-01T10:00:00+01:00", "rate": 90 },
      { "start": "2026-12-01T10:00:00+01:00", "end": "2026-12-01T12:00:00+01:00", "rate": 40 },
      { "start": "2026-12-01T12:00:00+01:00", "end": "2026-12-01T14:00:00+01:00", "rate": 80 }
    ]
  }
}
```

Here the earliest failure is 13:00 on 1 December. The one-hour repair fits in the 10:00–12:00 low-load period, where one hour of downtime costs an estimated 40 tonnes of output. `rate` and `ratedOutputPerHour` are in the named unit per hour. Use a positive rated output and repair duration, and a finite, nonnegative rate for each interval. Name and unit are required. Each interval needs explicit start and end timestamps with a timezone. Intervals may be adjacent or leave gaps and must never overlap.

Omit `productionPlan` to retain the current plan. Send `"productionPlan": null` with a current frame timestamp to withdraw it. An expired plan or a plan published in the future cannot produce a recommendation. Republish the plan after reconnecting.

### Acquisition channels

Use the following station IDs and field names. The catalogue in `src/config/sensors.ts` contains the engineering units, display precision, thresholds and assembly positions. Calculated fields are produced locally from fresh prerequisites.

| ID | Location | Acquisition fields |
| --- | --- | --- |
| M1, M2, P1, P2 | Motor and pump bearing housings | vibrationH, vibrationV, vibrationA, accelerationRms, peakAcceleration, envelope, temperature, displacement, dominantFrequency |
| PT1 | Suction spool | suctionPressure |
| PT2 | Discharge riser | dischargePressure |
| FT1 | Discharge flow meter | flowRate, fluidTemperature |
| CT1 | Motor electrical input | current1, current2, current3, activePower, powerFactor, energy |
| VT1 | Line supply at the terminal box | voltage12, voltage23, voltage31 |
| WT1 | Motor winding | windingTemperature |
| RPM1 | Shaft pickup and drive | rpm, frequency, shaftTorque, hours |
| ST1 | Mechanical seal | sealTemperature, leakage |

Legacy `motor` and `pump` groups accept matching acquisition fields from the brief. Singular `voltage` maps to voltage12 and `current` to current1. Other phases remain unavailable until measured. A triaxial accelerometer supplies vibration channels through signal processing. Thermal probes, transmitters, the drive and a power meter supply their respective channels. A single MPU6050 does not supply hydraulic or three-phase electrical data.

### MQTT bridge

The optional Node process subscribes to an MQTT broker and distributes read-only WebSocket updates. Install the main project dependencies with `npm ci` first. In a POSIX terminal run

```sh
MQTT_URL=mqtt://localhost:1883 npm run bridge
```

On Windows PowerShell use

```powershell
$env:MQTT_URL = "mqtt://localhost:1883"
npm run bridge
```

The default browser endpoint is **ws://localhost:8787**. Publish a full frame on `plant/P-101/telemetry` or a timestamped station packet on a topic such as `plant/P-101/P1`. This shell example publishes an illustrative hardware-interface test sample using Mosquitto and a current timestamp.

```sh
mosquitto_pub -h localhost -t plant/P-101/P1 \
  -m "{\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"vibrationH\":1.31,\"temperature\":46.8}"
```

Set MQTT_URL, MQTT_USERNAME and MQTT_PASSWORD on the bridge host. A broker URL may use mqtts://. BRIDGE_HOST and BRIDGE_PORT configure the listener. Its default is loopback. ALLOWED_ORIGINS accepts a comma-separated list of trusted viewer origins for remote access. For a headset or hosted viewer, use a reachable TLS gateway with the appropriate origin and network access. Browser code contains no broker credentials.

### Calculated values

A **ƒ** next to a field identifies a calculated value. All calculations use the oldest contributing sample to determine freshness. A missing prerequisite or undefined ratio produces N/A.

| Quantity | Calculation and assumption |
| --- | --- |
| Differential pressure | Discharge minus suction pressure, in bar |
| Pump head | Δp × 100,000 / (ρg), in metres. Pressure taps are assumed to have equal elevation and velocity. The demo uses water density 998 kg/m³. |
| Hydraulic power | Δp in bar × flow in m³/h / 36, in kW |
| Shaft power | Torque in N·m × RPM × 2π / 60,000, in kW |
| Pump efficiency | 100 × hydraulic power / positive shaft power |
| Motor load | 100 × shaft power / rated shaft power |
| Apparent power | √3 × mean line-to-line voltage × mean line current / 1,000, in kVA |
| Reactive power magnitude | √(apparent power² − active power²), in kvar, for balanced sinusoidal three-phase operation |

The idealized electrical model estimates reactive power magnitude. A VFD with appreciable harmonics or phase imbalance requires a suitable power meter and an adapted calculation. In simulation, nominal flow of about 150 m³/h and a pressure increase of about 3.4 bar yield roughly 14.2 kW of hydraulic power. At 76% pump and 92.2% motor efficiency, the corresponding electrical input is roughly 20 kW. The 37 kW figure is the motor nameplate rating.

## Inspect in a VR headset

On a Quest 2, Quest 3 or Quest 3S, open the viewer in Meta Quest Browser. On PC VR, start a compatible OpenXR runtime and use a browser that exposes immersive WebXR. Use a secure HTTPS origin, or localhost on the device itself. With a Quest linked by USB and developer mode enabled, a convenient local route is

```sh
npm start
# In a second terminal with Android platform tools installed
adb reverse tcp:4173 tcp:4173
```

Open **http://localhost:4173** inside the headset. Choose **Enter VR**, or press **V** with a connected keyboard, when the browser offers immersive VR. If you are bridging hardware over USB as well, forward port 8787 separately. For wireless use, the viewer must have a trusted HTTPS origin reachable by the headset. A PC’s localhost refers to that PC.

| Action | VR control |
| --- | --- |
| Look or lean closer | Turn or move your head within your play boundary. |
| Walk or strafe | Move the left thumbstick. |
| Turn in place | Flick the right thumbstick left or right for a 30° turn. |
| Teleport | Point at an open patch of floor and press the trigger, or pinch with supported hand tracking. |
| Inspect a station | Point at a component or its spatial measurement card and press the trigger or pinch. |
| Show or hide the inspection tablet | Press A or X. With a controller or hand, you can also point upward into empty space and press the trigger or pinch. |

The tablet lets you browse the 12 stations, read their channels and switch visualization modes. VR panels are textured 3D planes with physical leader lines. Local input profiles and locally drawn controller rays keep the viewer usable offline.

## Extend the twin

- **Add a measurement** in `src/config/sensors.ts`, attach its key to the relevant station, and add a simulator value if appropriate. For a calculated quantity, set its derived flag and define its prerequisites and equation in `src/data/telemetry.ts`.
- **Add a station** by extending SensorId and the station catalogue. Specify its owning part and mount coordinates in metres. Add compact-label placement preferences in the desktop and XR views, a corresponding hardware topic in the bridge and its simulation inputs.
- **Change units** by keeping a documented canonical acquisition unit. Convert at ingestion or in a shared display conversion, update the catalogue and test derived equations and alarm boundaries in that unit. Changing a unit label alone gives an incorrect number.
- **Change thresholds** in the catalogue’s bounds arrays. The illustrative velocity bands in mm/s are Normal below 1.4, Acceptable from 1.4, Warning from 2.8 through 4.5, and Critical above 4.5. Set thresholds for the actual machine, mounting and sensor classification.
- **Change the machine** in `src/model`. Fins, bolts and rolling elements use instancing. The volute, impeller vanes and perforated guard use procedural surfaces. `src/viewer` owns mouse and touch navigation, selection and projected labels. `src/xr` owns tracked input and spatial panels.

## Demonstration films

The two French walkthroughs are rendered from the same model, physics and thresholds. Their voice-over is synthesized using Piper's French SIWIS model. The P1 alert and surface colours are illustrative. The inspection film uses a virtual camera in the factory model. The films run for approximately 29 and 31 seconds, with narration and burned-in French captions.

To reproduce the films, install the main dependencies and enter the **films** directory. Install its two rendering dependencies, and have FFmpeg and Chromium available. Set CHROMIUM_PATH to your Chromium executable. The included WAV narration and timing files allow offline rendering.

```sh
cd films
npm ci
CHROMIUM_PATH=/usr/bin/chromium npm run render -- ./rendered
```

## Verification

Automated tests cover input validation, independently timestamped partial updates, stale values, out-of-order packets, explicit nulls, calculated power and head, threshold boundaries, simulated wear, shutdown and cooling. The desktop viewer was also exercised in Chromium. A local MQTT broker and test packets exercised the bridge. An emulated Quest session exercised controller selection, a spatial P1 panel, the tablet, teleportation, snap turning and session exit. Physical headset comfort, on-device frame rate and plant sensor calibration still require field testing.

See THIRD-PARTY.md for dependency and narration credits.

To repeat the browser and emulated-controller checks, build the main application, then run the following from the project folder. The suite starts its own local HTTP, MQTT and WebSocket listeners and closes them when it finishes.

```sh
cd qa
npm ci
CHROMIUM_PATH=/usr/bin/chromium npm test
```
