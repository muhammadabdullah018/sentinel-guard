import { openDashboard } from "./actions";
import { Submit } from "./fields";

/** On only where the host has a password for the open account (tools/one_click.py). */
export const oneClickOn = () => Boolean(process.env.ONE_CLICK_PASSWORD);

export function OneClick() {
  return <form action={openDashboard}><Submit busy="Opening…">Open the dashboard</Submit></form>;
}
