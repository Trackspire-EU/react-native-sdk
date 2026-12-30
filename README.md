# Trackspire React Native SDK

Analytics for React Native and Expo apps with [Trackspire](https://trackspire.eu): screen views, custom events,
errors, user identification and app starts. Events are queued on the device and sent once the network is back,
also after the app was closed in between.

- Only `react-native` as peer dependency, no native module of its own: works in Expo Go, development builds and
  bare React Native apps.
- iOS and Android builds report into the same Trackspire site, even with different bundle ID and package name.
- No device identifiers and no install ID: no IDFA, no Android ID, nothing that identifies the device is stored.

## Setup in Trackspire

Create a site of type **App** and enter the iOS bundle ID and/or Android package name of your app. Events from
any other identifier are discarded.

## Installation

```bash
npm install @trackspire/react-native @react-native-async-storage/async-storage
```

`@react-native-async-storage/async-storage` keeps the user ID, the opt-out and unsent events
across app starts. Any storage with the same `getItem`/`setItem`/`removeItem` interface works as well.

## Usage

Initialise the SDK once when the app starts, e.g. in the root layout:

```ts
import trackspire from "@trackspire/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

trackspire.init({
  analyticsHost: "https://api.trackspire.eu",
  siteId: "42",
  appIdentifier: {
    ios: "com.example.app",
    android: "com.example.app",
  },
  storage: AsyncStorage,
  // Optional with expo-application installed, it knows version and build of the running app
  appVersion: "1.4.0",
  appBuild: "42",
});
```

Then track what happens in the app:

```ts
trackspire.screen("/settings");
trackspire.event("mix_saved", { bpm: 128 });
trackspire.error(error, { context: "import" });
trackspire.identify("user-123");
trackspire.clearUserId();
```

### Screens with expo-router

```tsx
import { usePathname } from "expo-router";
import trackspire, { useScreenTracking } from "@trackspire/react-native";

export default function RootLayout() {
  useScreenTracking(trackspire, usePathname());
  // ...
}
```

### Screens with React Navigation

```tsx
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import trackspire, { createNavigationTracker } from "@trackspire/react-native";

const navigationRef = createNavigationContainerRef();
const tracker = createNavigationTracker(trackspire, navigationRef);

<NavigationContainer ref={navigationRef} onReady={tracker.onReady} onStateChange={tracker.onStateChange}>
  {/* ... */}
</NavigationContainer>;
```

## Configuration

| Option | Default | |
|---|---|---|
| `analyticsHost` | – | Address of the Trackspire API |
| `siteId` | – | ID of the site in Trackspire |
| `appIdentifier` | from `expo-application` | One identifier for both platforms or `{ ios, android }` |
| `storage` | in memory | Persistent key-value storage, e.g. AsyncStorage |
| `appVersion` | from `expo-application` | Sent with `app_open`, errors and in the user agent |
| `appBuild` | from `expo-application` | Build number, sent like `appVersion` |
| `trackAppLifecycle` | `true` | Sends `app_open` and `app_background` |
| `maxQueueSize` | `500` | Events kept while offline, the oldest are dropped beyond it |
| `debug` | `false` | Logs to the console |

Without `appIdentifier` the SDK reads the identifier of the running build from `expo-application` if it is
installed. In Expo Go that is the identifier of Expo Go itself, so pass `appIdentifier` explicitly there.

## Privacy and opt-out

The SDK stores no install or device ID. The server tells users apart by a hash of IP address and user agent; with
"Salt User IDs" on (the default for new sites) that hash changes every day, so a user counts once per day and is not
recognised across days. Because many phones share an IP address on mobile networks and all installs of the same app
version send the same user agent, user counts in apps are less exact than on the web. An install ID that an earlier
SDK version stored is removed on the next `init`.

The storage only keeps the opt-out choice, unsent events and, after `identify()`, the user ID you pass, so call
`identify()` only where you have a legal basis for that. Let users opt out at any time; the choice is kept:

```ts
trackspire.setEnabled(false); // stops tracking and drops unsent events
trackspire.setEnabled(true);
```

Update your privacy policy, the App Store privacy labels and the Google Play data safety form accordingly.

## API

| Method | |
|---|---|
| `init(config)` | Starts the SDK, resolves once the stored state is loaded |
| `screen(name, { title? })` | Screen view; the same screen twice in a row counts once |
| `event(name, properties?)` | Custom event, properties are strings, numbers, booleans or `null` |
| `error(error, properties?)` | Caught error with message and stack |
| `identify(userId)` / `clearUserId()` / `getUserId()` | Links the install to a user of your app |
| `setEnabled(enabled)` / `isEnabled()` | Opt-out and opt-in |
| `flush()` | Sends queued events now |
| `cleanup()` | Stops listeners and timers, queued events stay stored |

## Limitations

- Events are stored with the time they reach the server; events sent after a long offline period appear at that
  time.
- Uncaught errors are not collected automatically; report them with `error()`.

## License

MIT
