import { tm } from "../lang";

/** What went wrong, in the reader's language: the message may come as the server or api.ts words it. */
export const Oops = ({ error }: { error?: string | null }) =>
  error ? (
    <p class="error" role="alert">
      {tm(error)}
    </p>
  ) : null;
