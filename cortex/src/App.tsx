import {
  useState,
} from "react";

import { IdleScreen } from "./components/IdleScreen/IdleScreen";
import { CoreEventsProvider } from "./components/CoreEvents/CoreEventsProvider";
import { NotificationProvider } from "./components/Notifications/NotificationProvider";
import Home from "./pages/Home";

import "./App.css";


type AppMode =
  | "idle"
  | "active";


/* Root Cortex application — Home stays mounted at all times and the
   idle screen fades in/out on top of it, so waking never feels like
   loading a new screen */
function App() {
  const [appMode, setAppMode] =
    useState<AppMode>("idle");


  /* Complete the idle-screen wake sequence */
  function wakeJarvis(): void {
    setAppMode("active");
  }


  /* Return Cortex to its cinematic idle entry point */
  function sleepJarvis(): void {
    setAppMode("idle");
  }


  return (
    <NotificationProvider>
      <CoreEventsProvider>
      <Home
        isAwake={appMode === "active"}
        onSleep={sleepJarvis}
      />

      <IdleScreen
        onWake={wakeJarvis}
        isDismissed={appMode === "active"}
      />
      </CoreEventsProvider>
    </NotificationProvider>
  );
}


export default App;
