import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useRouteError } from "react-router-dom";
import { Button, Empty, Feedback, Skeleton } from "../ui";
import { makeClient } from "./live";
import { AlertTriangle, SearchX } from "lucide-react";

const Overlay = lazy(() => import("../overlay/OverlayPage"));
const Shell = lazy(() => import("./Shell"));
const Auth = lazy(() => import("../pages/Auth"));
const Viewer = lazy(() => import("../pages/Viewer"));
const Overview = lazy(() => import("../pages/Overview"));
const Donations = lazy(() => import("../pages/Donations"));
const Leaderboard = lazy(() => import("../pages/Leaderboard"));
const Music = lazy(() => import("../pages/Music"));
const Overlays = lazy(() => import("../pages/Overlays"));
const Studio = lazy(() => import("../pages/Studio"));
const Goals = lazy(() => import("../pages/Goals"));
const Analytics = lazy(() => import("../pages/Analytics"));
const Settings = lazy(() => import("../pages/Settings"));
const Devices = lazy(() => import("../pages/Devices"));
const Iphone = lazy(() => import("../pages/Iphone"));
const Pair = lazy(() => import("../pages/Pair"));
const Integrations = lazy(() => import("../pages/Integrations"));

const wait = (n: ReactNode) => <Suspense fallback={<Skeleton className="h-64" />}>{n}</Suspense>;

function Root() {
  const [client] = useState(makeClient);
  document.body.classList.add("app");
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user"><Feedback><div className="ambient min-h-dvh"><Suspense fallback={null}><Outlet /></Suspense></div></Feedback></MotionConfig>
    </QueryClientProvider>
  );
}

function Crash() {
  const e = useRouteError();
  console.error(e);
  return <div className="grid min-h-dvh place-items-center bg-bg text-ink"><Empty icon={<AlertTriangle />} title="Страница сломалась" action={<Button variant="primary" onClick={() => location.reload()}>Перезагрузить</Button>}>Данные не пострадали. Если ошибка повторится, сообщите её время администратору.</Empty></div>;
}
const Missing = () => <div className="grid min-h-dvh place-items-center"><Empty icon={<SearchX />} title="Страница не найдена" action={<a className="text-lime underline" href="/app">Открыть панель</a>}>Проверьте адрес.</Empty></div>;

const router = createBrowserRouter([
  // Outside Root on purpose: no admin styles, queries or toasts can end up on air.
  { path: "/overlay/:token", element: <Suspense fallback={null}><Overlay /></Suspense>, errorElement: <></> },
  { element: <Root />, errorElement: <Crash />, children: [
    { path: "/", element: <Navigate to="/app" replace /> },
    { path: "/login", element: <Auth /> },
    { path: "/pair", element: <Pair /> },
    { path: "/iphone", element: <Iphone /> },
    { path: "/c/:slug", element: <Viewer /> },
    { path: "/app", element: <Shell />, children: [
      { index: true, element: wait(<Overview />) },
      { path: "donations", element: wait(<Donations />) },
      { path: "leaderboard", element: wait(<Leaderboard />) },
      { path: "music", element: wait(<Music />) },
      { path: "overlays", element: wait(<Overlays />) },
      { path: "overlays/:id", element: wait(<Studio />) },
      { path: "goals", element: wait(<Goals />) },
      { path: "analytics", element: wait(<Analytics />) },
      { path: "settings", element: wait(<Settings />) },
      { path: "devices", element: wait(<Devices />) },
      { path: "integrations", element: wait(<Integrations />) },
    ] },
    { path: "*", element: <Missing /> },
  ] },
]);

export default function App() { return <RouterProvider router={router} />; }
