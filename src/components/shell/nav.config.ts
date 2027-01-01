import type { LucideIcon } from "lucide-react";
import {
  MapPinned,
  Lightbulb,
  LayoutDashboard,
  Sparkles,
  Recycle,
  Calendar,
  Globe,
  TrendingUp,
  Heart,
  Library,
  LineChart,
  Package,
  Settings,
  Users,
  UserCog,
  Workflow,
  Briefcase,
  Megaphone,
  Receipt,
  Store,
  Target,
  Radar,
  AtSign,
  ScanSearch,
  Camera,
  Search,
  CheckSquare,
  ClipboardList,
} from "lucide-react";

export type NavChild = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  description?: string;
  adminOnly?: boolean;
  /** Sub-items rendered nested under this item (always expanded) */
  children?: NavChild[];
};

export type NavSection = {
  label: string;
  items: NavItem[];
};

export const navigation: NavSection[] = [
  {
    label: "Operations",
    items: [
      {
        label: "Today",
        href: "/dashboard",
        icon: LayoutDashboard,
        description: "What needs you today + sales pulse",
      },
      {
        label: "Tasks",
        href: "/tasks",
        icon: CheckSquare,
        description: "Assign work, get pinged when it's due",
      },
      {
        label: "AI Content Studio",
        href: "/studio",
        icon: Sparkles,
        description: "Generate captions, blogs, devotionals",
      },
      {
        label: "Post Ideas",
        href: "/post-ideas",
        icon: Lightbulb,
        description: "What to post next, from what's working",
      },
      {
        label: "Repurpose Engine",
        href: "/repurpose",
        icon: Recycle,
        description: "One asset → every channel",
      },
      {
        label: "Calendar",
        href: "/calendar",
        icon: Calendar,
        description: "Schedule + campaigns",
      },
    ],
  },
  {
    label: "Business",
    items: [
      {
        label: "CRM",
        href: "/crm",
        icon: Briefcase,
        description: "Customers, sales, analytics",
        children: [
          {
            label: "Customers",
            href: "/crm",
            icon: Users,
          },
          {
            label: "Sales",
            href: "/sales",
            icon: Receipt,
          },
          {
            label: "Prospecting",
            href: "/prospects",
            icon: Target,
          },
          {
            label: "Order requests",
            href: "/order-requests",
            icon: ClipboardList,
          },
          {
            label: "Samples",
            href: "/samples",
            icon: Package,
          },
          {
            label: "Lounge Finder",
            href: "/territories",
            icon: MapPinned,
          },
          {
            label: "Analytics",
            href: "/crm/analytics",
            icon: LineChart,
          },
        ],
      },
      {
        label: "Influencers",
        href: "/influencers",
        icon: Megaphone,
        description: "Seed cigars, track posts",
      },
      {
        label: "Social Scouting",
        href: "/social/mentions",
        icon: Radar,
        description: "Find accounts, daily hashtags, who's tagging you",
        children: [
          {
            label: "Mentions inbox",
            href: "/social/mentions",
            icon: AtSign,
          },
          {
            label: "Capture",
            href: "/social/capture",
            icon: Camera,
          },
          {
            label: "Find accounts",
            href: "/social/find",
            icon: Search,
          },
          {
            label: "Handle lookup",
            href: "/social/lookup",
            icon: ScanSearch,
          },
        ],
      },
      {
        label: "Sales Events",
        href: "/events",
        icon: Store,
        description: "Sell at events — tap or voice tally",
      },
      {
        label: "Inventory",
        href: "/inventory",
        icon: Package,
        description: "SKUs, stock levels, reorder alerts",
      },
      {
        label: "Forecasting",
        href: "/forecasting",
        icon: LineChart,
        description: "Revenue, margins, scenarios",
      },
    ],
  },
  {
    label: "Channels",
    items: [
      {
        label: "Telegram",
        href: "/telegram",
        icon: Users,
        description: "Brotherhood community ops",
      },
      {
        label: "WordPress",
        href: "/wordpress",
        icon: Globe,
        description: "Blog posts + status",
      },
    ],
  },
  {
    label: "Insight",
    items: [
      {
        label: "Analytics",
        href: "/analytics",
        icon: TrendingUp,
        description: "Performance across channels",
      },
    ],
  },
  {
    label: "Brand & System",
    items: [
      {
        label: "Brand Voice",
        href: "/brand-voice",
        icon: Heart,
        description: "Tone memory + guardrails",
      },
      {
        label: "Asset Library",
        href: "/library",
        icon: Library,
        description: "Images, video, audio, PDFs",
      },
      {
        label: "Workflows",
        href: "/workflows",
        icon: Workflow,
        description: "Automation when content publishes",
      },
      {
        label: "Team",
        href: "/settings/team",
        icon: UserCog,
        description: "Invite-only access",
        adminOnly: true,
      },
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
      },
    ],
  },
];
