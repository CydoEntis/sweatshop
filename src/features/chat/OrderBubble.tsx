import { ICON } from "../../shared/ui/Icons";
import { useState } from "react";
import { plural, withCommas } from "../../shared/format";
import { LEVELS } from "../rage/rage";
import type { Order } from "../../shared/types";
import { orderDetail } from "./chatText";
import { copyText, MessageActions, PENCIL_ICON, Thumb } from "./MessageParts";

/** One of the boss's orders: the words, the heat and points it scored, and what Sweatshop added. */
export function OrderBubble({ m, onEdit, onToast }: { m: Order; onEdit: (text: string) => void; onToast: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const level = LEVELS[m.level];
  const detail = orderDetail(m);
  return (
    <div className="order">
      <span className="order-line">
        <MessageActions
          items={[
            { label: "Copy", icon: ICON.copy, title: "Copy this order", run: () => copyText(m.words, onToast, "Order") },
            { label: "Edit", icon: PENCIL_ICON, title: "Edit: put this order back in the box to change and send again", run: () => onEdit(m.words) },
          ]}
        />
        <div className="bubble-me" style={{ opacity: m.scrapped ? 0.55 : 1 }}>
          {m.images.length > 0 && (
            <span className="order-imgs">
              {m.images.map((p) => (
                <Thumb key={p} path={p} />
              ))}
            </span>
          )}
          {m.words}
          {m.scrapped && <span className="scrapped">Changes scrapped</span>}
        </div>
      </span>
      <div className="order-meta" title={detail || undefined}>
        {m.live ? (
          <span className="order-live" title="Said to the foreman while it worked">
            to the foreman, mid-order
          </span>
        ) : (
          <span style={{ color: level.color }} className="strong order-level">
            {level.name} · +{withCommas(m.points)}
          </span>
        )}
        {m.added.length > 0 && (
          <button type="button" className="link" title="What Sweatshop added to your order" onClick={() => setOpen(!open)}>
            {open ? "hide" : `+${plural(m.added.length, "line")}`}
          </button>
        )}
      </div>
      {open && (
        <div className="mono added">
          {m.added.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
      )}
    </div>
  );
}
