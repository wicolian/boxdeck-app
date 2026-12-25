import { createFileRoute } from "@tanstack/react-router";
import { Reviews } from "../boxdeck/Reviews";
export const Route = createFileRoute("/_chat/reviews")({ component: Reviews });
