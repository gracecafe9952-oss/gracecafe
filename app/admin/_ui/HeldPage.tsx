"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { HeldBill } from "@/lib/types";
import { rupee } from "@/lib/money";
import { useAdmin } from "./Store";
import { Slip, parseFormat } from "./receipt";
import { Badge, Btn, Empty, Icon, Kpi, Page, PageHead, SearchBox, ago, cx, fmtDateTime } from "./kit";

type HLine = { name?: string; qty?: number; price?: string | number };

const linesOf = (h: HeldBill): HLine[] => (Array.isArray(h.draft.lines) ? (h.draft.lines as HLine[]) : []);

/** Every bill parked with Hold in Billing, with what is on it and what was already billed. Resume opens it in Billing. */
export default function HeldPage() {
  const { s, act, confirm, now, print } = useAdmin();
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<Record<string, number[]>>({}); // per held bill: the lines ticked for a quick slip
  const needle = q.trim().toLowerCase();

  /* newest activity first: the bill someone just held is the one most likely to be resumed */
  const list = useMemo(
    () =>
      [...s.held]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .filter((h) => !needle || `${h.customerName} ${h.customerPhone} ${linesOf(h).map((l) => l.name ?? "").join(" ")}`.toLowerCase().includes(needle)),
    [s.held, needle],
  );
  const worth = s.held.reduce((a, h) => a + h.total, 0);
  const oldest = s.held.reduce<number | null>((o, h) => (o === null || h.createdAt < o ? h.createdAt : o), null);

  /* Print slip: a bare slip of the ticked items (name, phone, items and prices; no invoice number or totals). */
  const printSlip = (h: HeldBill) => {
    const picked = linesOf(h).filter((_, k) => (ticked[h.id] ?? []).includes(k));
    if (!picked.length) return;
    print(<Slip shop={s.settings.shopName} logo={s.settings.logoUrl} name={h.customerName} phone={h.customerPhone} items={picked.map((l) => ({ name: (l.name ?? "").trim() || "Item", qty: l.qty ?? 1, price: Number(l.price) || 0 }))} fmt={parseFormat(s.settings.printFormat)} />);
  };

  const drop = async (h: HeldBill) => {
    const ok = await confirm({ title: `Delete ${h.customerName || h.customerPhone || "this held bill"}?`, body: `Its ${h.itemCount} item${h.itemCount === 1 ? "" : "s"} (${rupee(h.total)}) are removed. Nothing has been billed.`, ok: "Delete", danger: true });
    if (ok) await act("held.delete", { id: h.id });
  };

  return (
    <Page>
      <PageHead
        title="Held bills"
        sub="Bills parked while the customer orders more. Resume one in Billing when they're ready to pay."
        right={
          <Link href="/admin/billing" className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-[13px] font-bold text-white hover:bg-slate-800">
            <Icon name="billing" size={16} /> Back to Billing
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Kpi label="On hold" value={s.held.length} hint="Bills waiting to be finished" icon="clock" tone="amber" />
        <Kpi label="Waiting to be billed" value={rupee(worth)} hint="Added up across held bills" icon="rupee" tone="emerald" />
        <Kpi label="Waiting longest" value={oldest ? ago(oldest, now) : "—"} hint="Since the oldest was first held" icon="clock" tone="sky" small />
      </div>

      {s.held.length > 0 && (
        <div className="mb-4">
          <SearchBox value={q} onChange={setQ} placeholder="Find by name, mobile or item" className="w-full sm:w-80" />
        </div>
      )}

      {!s.held.length ? (
        <Empty icon="clock" title="Nothing on hold">
          Press <b>Hold</b> in Billing to park a bill while a customer orders more. It shows up here.
        </Empty>
      ) : !list.length ? (
        <Empty icon="search" title="No held bill matches">
          Nothing on hold for &ldquo;{q}&rdquo;.
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {list.map((h) => {
            const lines = linesOf(h);
            const picks = ticked[h.id] ?? [];
            return (
              <li key={h.id} className="flex flex-col rounded-[18px] border border-slate-100 bg-white p-4 shadow-[0_2px_12px_-4px_rgba(15,23,42,.1)] sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <b className="block truncate text-[17px] font-extrabold text-slate-900">{h.customerName || "Walk-in customer"}</b>
                    <span className="adm-num block truncate text-[12.5px] text-slate-500">{h.customerPhone || "no mobile"}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <b className="adm-num block text-[19px] font-extrabold text-red-600">{rupee(h.total)}</b>
                    <span className="text-[11.5px] text-slate-400">{h.itemCount} item{h.itemCount === 1 ? "" : "s"}</span>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Badge tone="amber">Held {h.holds}×</Badge>
                  <span className="self-center text-[11.5px] text-slate-400" title={fmtDateTime(h.createdAt)}>
                    held {ago(h.createdAt, now)}
                    {h.updatedAt - h.createdAt > 60000 ? ` · changed ${ago(h.updatedAt, now)}` : ""}
                  </span>
                </div>

                <ul className="adm-scroll mt-3 max-h-44 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-[13px]">
                  {lines.map((l, k) => (
                    <li key={k} className="flex items-start justify-between gap-3">
                      <label className="flex min-w-0 cursor-pointer items-start gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-slate-800"
                          checked={picks.includes(k)}
                          onChange={(e) => setTicked((t) => ({ ...t, [h.id]: e.target.checked ? [...(t[h.id] ?? []), k] : (t[h.id] ?? []).filter((x) => x !== k) }))}
                          aria-label="Tick to print this item on a slip"
                        />
                        <span className="min-w-0">
                          <b>{l.qty ?? 1}×</b> {l.name}
                        </span>
                      </label>
                      <span className="adm-num shrink-0 font-semibold text-slate-800">{rupee((Number(l.price) || 0) * (l.qty ?? 1))}</span>
                    </li>
                  ))}
                </ul>

                <div className={cx("mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3")}>
                  <Btn kind="soft" icon="print" disabled={!picks.length} onClick={() => printSlip(h)} title="Tick items, then print a quick slip of just those: no invoice number">
                    Print{picks.length ? ` (${picks.length})` : ""}
                  </Btn>
                  <Btn kind="plain" icon="trash" className="text-red-600 hover:bg-red-50" onClick={() => drop(h)}>
                    Delete
                  </Btn>
                  <Link href={`/admin/billing?resume=${h.id}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-[13px] font-bold text-white hover:bg-red-700">
                    Resume in Billing
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
