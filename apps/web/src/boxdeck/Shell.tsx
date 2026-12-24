import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { JarvisButton } from "./Jarvis";
import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { BrainIcon, MessagesSquareIcon, ServerIcon, ChartNoAxesColumnIcon } from "lucide-react";
import { isHomeDraftOpen } from "../homeDraft";
import "./shell.css";

const screens = ["/mind", "/machines", "/limits", "/reviews"] as const;
export function isDeck(path: string) {
  return screens.some((to) => path === to || path === to + "/");
}
export function DeckBar() {
  const gt = useGT();
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const tabs = [
    { to: "/mind", label: gt`Mind`, icon: BrainIcon },
    { to: "/", label: gt`Work`, icon: MessagesSquareIcon },
    { to: "/reviews", label: gt`Reviews`, icon: PullRequestGlyph.pullRequest },
    { to: "/machines", label: gt`Machines`, icon: ServerIcon },
    { to: "/limits", label: gt`Usage`, icon: ChartNoAxesColumnIcon },
  ] as const;
  return (
    <nav aria-label={gt`Main navigation`} data-bd-bar="">
      <Link to="/mind" data-bd-brand="" aria-label={gt`Mind`}>
        <span />
        boxdeck
      </Link>
      {tabs.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          onClick={(event) => {
            if (
              to === "/" &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.metaKey &&
              isHomeDraftOpen(router)
            )
              event.preventDefault();
          }}
          to={to}
          hash={to === "/" ? "work" : ""}
          data-current={(to === "/" ? !isDeck(path) : path === to) || undefined}
          data-bd-tab=""
        >
          <Icon size={16} aria-hidden />
          {label}
        </Link>
      ))}
      <JarvisButton />
    </nav>
  );
}
export function WorkControls() {
  const gt = useGT();
  return (
    <div data-bd-controls="">
      <Link to="/mind" title={gt`Mind`} aria-label={gt`Mind`}>
        <BrainIcon size={18} />
      </Link>
      <JarvisButton />
    </div>
  );
}
