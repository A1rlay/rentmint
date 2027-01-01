export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={"rm-mark " + className}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect className="rm-mark__stem" x="3.5" y="2.5" width="7" height="19" rx="3.5" />
        <circle className="rm-mark__coin" cx="17" cy="7.25" r="4.75" />
      </svg>
      RentMind
    </span>
  );
}
