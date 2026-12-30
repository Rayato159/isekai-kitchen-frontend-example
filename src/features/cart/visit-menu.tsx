"use client";

import { Icon } from "../../shared/icon";
import { LiveStatus, useLive } from "../../shared/live";
import { OrdersDialog } from "../orders/orders-dialog";
import { useOrders } from "../orders/use-orders";
import type { GuestView } from "../visits/use-visit";
import { guestHeader } from "../visits/contract";
import { MenuContent } from "../menu/menu-browser";
import { formatPrice, type Language, type Menu } from "../menu/menu";
import { CartDialog } from "./cart-dialog";
import { LineForm } from "./line-form";
import { useCart } from "./use-cart";
import styles from "./cart.module.css";

type Props = {
  menu: Menu | null;
  lang: Language;
  visit: GuestView;
  expire: () => void;
  connected: boolean;
  checkVisit: () => Promise<boolean | undefined>;
};

export function VisitMenu({ menu, lang, visit, expire, connected, checkVisit }: Props) {
  const cart = useCart(menu);
  const { panel, close, openCart, refresh, checkout, history, pollOrders } = useOrders(visit, cart, expire);
  const live = useLive(async () => {
    const results = await Promise.all([checkVisit(), pollOrders(), cart.pollMenu()]);
    if (results.includes(false)) return false;
    return results.includes(undefined) ? undefined : true;
  }, true, 5000, {
    route: "/api/orders/events", header: guestHeader, context: visit.context,
    body: JSON.stringify({ tableId: visit.tableId, sessionId: visit.sessionId }),
  });
  const table = visit.number;
  const th = lang === "th";
  return <>
    <LiveStatus live={live} lang={lang} />
    <MenuContent menu={cart.menu} lang={lang} dishActions={(dish, dismiss) => !checkout.locked &&
      <LineForm lang={lang} price={dish.priceSatang} unavailable={!dish.available} save={(quantity, note) => {
        if (!cart.add(dish, quantity, note)) return false;
        dismiss();
        return true;
      }} />
    } />
    <div className={styles.dock}>
      <button className={styles.orders} data-action="orders" aria-haspopup="dialog" onClick={refresh}>
        <Icon name="audit" />
        {th ? "ออเดอร์ของโต๊ะ" : "Table orders"}
        {history.snapshot && <span data-live-total="">{formatPrice(history.snapshot.totalSatang)}</span>}
      </button>
      {cart.count > 0 && <button className={styles.primary} data-action="cart" aria-haspopup="dialog" onClick={openCart}>
        <Icon name="basket" />
        {checkout.locked ? (th ? "ตรวจผล" : "Retry") : (th ? "ตะกร้า" : "Basket")}
        <span className={styles.count}>{cart.count}</span>
        <strong>{formatPrice(cart.total)}</strong>
      </button>}
    </div>
    {panel === "cart" && <CartDialog {...{ cart, lang, table, close, checkout }}
      connected={connected && live.online && (live.ready || live.last === null)} />}
    {panel === "orders" && <OrdersDialog {...{ lang, table, live, close, refresh, ...history }} />}
  </>;
}
