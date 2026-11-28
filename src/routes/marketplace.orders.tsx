import {createFileRoute,Outlet} from "@tanstack/react-router";
export const Route=createFileRoute("/marketplace/orders")({component:()=> <Outlet/>});
