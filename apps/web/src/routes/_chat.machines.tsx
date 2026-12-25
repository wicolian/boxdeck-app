import { createFileRoute } from "@tanstack/react-router";
import { Machines } from "../boxdeck/Machines";
export const Route = createFileRoute("/_chat/machines")({ component: Machines });
