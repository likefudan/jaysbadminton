import { Card, Page } from "../components";
import { BASE } from "../base";
import { currentLang, t } from "../i18n";
import { useSiteTitle } from "../site";
import { type LegalDoc, OWNER_TERMS, PRIVACY, TERMS } from "./legalText";

/** The text alone: on its page, and in the panel over the application to start a group. */
function LegalText(props: { doc: LegalDoc }) {
  const site = useSiteTitle();
  const fill = (s: string) =>
    s
      .split("{site}")
      .join(site)
      .split("{host}")
      .join(location.host + BASE);
  return (
    <>
      {props.doc.sections.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.body.map((b, i) =>
            typeof b === "string" ? (
              <p key={i}>{fill(b)}</p>
            ) : (
              <ul key={i} class="legal-list">
                {b.map((item, j) => (
                  <li key={j}>{fill(item)}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
    </>
  );
}

function LegalPage(props: { title: string; doc: LegalDoc }) {
  return (
    <Page title={props.title} subtitle={props.doc.updated}>
      <Card>
        <LegalText doc={props.doc} />
      </Card>
    </Page>
  );
}

export const Privacy = () => <LegalPage title={t("隐私政策")} doc={PRIVACY[currentLang()]} />;

export const Terms = () => <LegalPage title={t("使用条款")} doc={TERMS[currentLang()]} />;

/** 群主条款: what the application to start a group links to; Rally's own, the same under every address. */
export const OwnerTerms = () => <LegalPage title={t("群主条款")} doc={OWNER_TERMS[currentLang()]} />;

/** The same text without a page around it: read over the application, which stays as it was filled in. */
export function OwnerTermsText() {
  const doc = OWNER_TERMS[currentLang()];
  return (
    <>
      <p class="muted">{doc.updated}</p>
      <LegalText doc={doc} />
    </>
  );
}
