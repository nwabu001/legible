import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import * as Sentry from "@sentry/react";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import { Report } from "./pages/Report";
import { Leaderboard } from "./pages/Leaderboard";
import { Compare } from "./pages/Compare";
import { Methodology } from "./pages/Methodology";
import { ApiDocs } from "./pages/ApiDocs";
import { NotFound } from "./pages/NotFound";
import "./styles.css";

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
if (dsn) {
  Sentry.init({
    dsn,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 0.2,
    environment: import.meta.env.MODE,
  });
}

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
const root = createRoot(document.getElementById("root")!);

if (!convexUrl) {
  root.render(
    <div className="narrow" style={{ padding: "96px 0" }}>
      <h1 className="display">Almost there.</h1>
      <p className="lede">Set <code>VITE_CONVEX_URL</code> (run <code>npx convex dev</code>) and reload.</p>
    </div>,
  );
} else {
  const convex = new ConvexReactClient(convexUrl);
  root.render(
    <StrictMode>
      <Sentry.ErrorBoundary
        fallback={
          <div className="narrow" style={{ padding: "96px 0" }}>
            <h1 className="display">Something broke.</h1>
            <p className="lede">The error was reported. Reload the page to try again.</p>
          </div>
        }
      >
        <ConvexProvider client={convex}>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="report/:id" element={<Report />} />
                <Route path="leaderboard" element={<Leaderboard />} />
                <Route path="compare" element={<Compare />} />
                <Route path="methodology" element={<Methodology />} />
                <Route path="api" element={<ApiDocs />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </ConvexProvider>
      </Sentry.ErrorBoundary>
    </StrictMode>,
  );
}
