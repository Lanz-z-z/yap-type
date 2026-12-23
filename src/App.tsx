import React from "react";
import { Showcase } from "./design-system/Showcase";
import { DesktopApp } from "./desktop/DesktopApp";
import { MobileApp } from "./mobile/MobileApp";
import { isTauriRuntime } from "./shared/api";

export const App: React.FC = () => {
  const mode = new URLSearchParams(window.location.search).get("mode");

  if (mode === "kit") {
    return <Showcase />;
  }
  if (mode === "desktop") {
    return <DesktopApp />;
  }
  if (mode === "mobile") {
    return <MobileApp />;
  }

  return isTauriRuntime() ? <DesktopApp /> : <MobileApp />;
};
