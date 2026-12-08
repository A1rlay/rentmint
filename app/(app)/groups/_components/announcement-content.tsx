import { IconPin } from "@/app/_components/icons";
import { formatPostedAt, isEdited, isoInstant } from "./board-format";

type Props = {
  /** Used to build the heading id the surrounding <article> is labelled by. */
  headingId: string;
  title: string | null;
  body: string;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Heading level under the section heading: 3 in both places it is used. */
  as?: "h3" | "h4";
  /**
   * Marks the announcement "Nuevo". Only the customer's portal passes it (see
   * `isRecent`); the owner wrote these and has nothing to catch up on.
   */
  fresh?: boolean;
};

/**
 * One announcement, read-only: heading, pinned mark, date, body.
 *
 * Shared by the owner's board and the customer's portal so the two cannot
 * drift. No "use client": it renders on the server, where the date is
 * formatted once, in the app's time zone.
 *
 * Title and body are plain text and are rendered as React text children —
 * `<b>` typed by an owner shows up as the three characters, never as markup.
 * `whitespace-pre-wrap` keeps the author's line breaks; `overflow-wrap:
 * anywhere` lets a long URL break instead of widening the page on a phone.
 */
export default function AnnouncementContent({
  headingId,
  title,
  body,
  pinned,
  createdAt,
  updatedAt,
  as: Heading = "h3",
  fresh = false,
}: Props) {
  const posted = formatPostedAt(createdAt);
  return (
    <>
      <header className="space-y-1.5">
        {title ? (
          <Heading
            id={headingId}
            className="text-base font-semibold text-foreground [overflow-wrap:anywhere]"
          >
            {title}
          </Heading>
        ) : (
          // An untitled announcement still gets a heading, so the board can be
          // walked heading by heading with a screen reader.
          <Heading id={headingId} className="sr-only">
            Aviso del {posted}
          </Heading>
        )}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {/* Both marks are words in a pill, never colour alone. */}
          {fresh && (
            <span
              // "info", not "success": in the portal green already means "paid".
              data-tone="info"
              className="inline-flex items-center rounded-full border px-2 py-0.5 font-semibold tone-surface"
            >
              Nuevo
            </span>
          )}
          {pinned && (
            <span
              data-tone="brand"
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold tone-surface"
            >
              <IconPin className="h-3.5 w-3.5" />
              Fijado
            </span>
          )}
          <span>
            <span className="sr-only">Publicado el </span>
            <time dateTime={isoInstant(createdAt)}>{posted}</time>
          </span>
          {isEdited({ createdAt, updatedAt }) && (
            <span>
              · editado el{" "}
              <time dateTime={isoInstant(updatedAt)}>{formatPostedAt(updatedAt)}</time>
            </span>
          )}
        </p>
      </header>
      <p className="text-sm text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">{body}</p>
    </>
  );
}
