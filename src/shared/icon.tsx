const paths = {
  basket: "M3 9h18l-2 10q-.2 1-2 1H7q-1.8 0-2-1L3 9Zm-1 0h20M6 9l4-6m8 6-4-6m-4.5 10 .5 3m4.5-3-.5 3",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2q-8 10 0 20 8-10 0-20Z",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",
  close: "M5 5l14 14M5 19 19 5",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  key: "M14.5 4.5a6 6 0 1 1-2.84 10.46L9 17.62V20H6v2H2v-4.38l7.04-7.04A6 6 0 0 1 14.5 4.5ZM16 8h.01",
  exit: "M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
  check: "m4 12 5 5L20 6",
  tables: "M4 5h16l2 7H2l2-7ZM4 12v8m16-8v8M7 12v4m10-4v4",
  catalog: "M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14M5 9h3m-3 4h3m8-4h3m-3 4h3",
  sales: "M3 3v18h18M7 17v-4m5 4V9m5 8V6m-10 2 5-4 5-2",
  store: "M4 11v10h16V11M3 4h18l1 5a3.3 3.3 0 0 1-6.6 0 3.4 3.4 0 0 1-6.8 0A3.3 3.3 0 0 1 2 9l1-5ZM9 21v-6h6v6",
  kitchen: "M6 14a5 5 0 1 1 1-10 6 6 0 0 1 10 0 5 5 0 1 1 1 10v7H6v-7Zm1 3h10",
  history: "M3 4v5h5M4 8a9 9 0 1 1-.5 7M12 7v5l3 2",
  team: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20c0-7 14-7 14 0M16 5a3.5 3.5 0 0 1 0 7m2 3q4 1 4 5",
  accounts: "M12 2 3 6v6q1 7 9 10 8-3 9-10V6l-9-4ZM8 12l3 3 5-6",
  audit: "M8 5H4v16h16V5h-4M8 3h8v4H8zM8 12h8m-8 4h5",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zm7 0v3m-7 4h3m4 0h.01",
  refresh: "M21 4v6h-6m-12 10v-6h6M4 9a8.5 8.5 0 0 1 16-1M20 15a8.5 8.5 0 0 1-16 1",
  sparkle: "M12 1q1 10 10 11-9 1-10 11Q11 13 2 12 11 11 12 1Z",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill={name === "sparkle" ? "#ffdf83" : "none"}
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
