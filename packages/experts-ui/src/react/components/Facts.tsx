import type { ReactNode } from 'react';

/** One fact of `<Facts/>`. */
export type Fact = {
  /** Unique among the facts. */
  id: string;
  label: ReactNode;
  value: ReactNode;
};

export type FactsProps = {
  facts: Fact[];
  className?: string;
};

/** What is known of one thing: a name and its value per row. */
export const Facts = (props: FactsProps) => (
  <dl className={['experts-data__fields experts-facts', props.className].filter(Boolean).join(' ')}>
    {props.facts.map((fact) => (
      <div key={fact.id}>
        <dt>{fact.label}</dt>
        <dd>
          <div className="experts-facts__value">{fact.value}</div>
        </dd>
      </div>
    ))}
  </dl>
);
