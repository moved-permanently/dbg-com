import { notFound } from 'next/navigation';
import { graphql } from '../../../lib/api.mjs';
import { INSTRUMENT_QUERY, instrumentView } from '../../../lib/map.mjs';

export const dynamicParams = false;
export function generateStaticParams() {
  return [{ isin: 'DE0005810055' }];
}

export default async function Instrument({ params }) {
  const { isin } = await params;
  const view = instrumentView(await graphql(INSTRUMENT_QUERY, { isin }));
  if (!view) notFound();
  return (
    <>
      <h1>{view.name}</h1>
      <table>
        <tbody>
          {view.facts.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}
        </tbody>
      </table>
      {view.testData ? <p className="note">Test data: invented for the showcase, not real reference data.</p> : null}
      <p className="note">GraphQL <code>instrument(isin: "{isin}")</code>; reference data only (the API has no quote for single instruments).</p>
    </>
  );
}
