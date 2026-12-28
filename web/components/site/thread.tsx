/** The dot, its thread, and the three lines to the slices. Story moves them; without it they stay hidden. */
export function Thread() {
  return (
    <>
      <div className="thread" aria-hidden="true">
        <i className="thread-line" />
        <i className="thread-slice" /><i className="thread-slice" /><i className="thread-slice" />
      </div>
      <i className="traveller" aria-hidden="true" />
    </>
  );
}
