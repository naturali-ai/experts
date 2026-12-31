import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageLayout, PageSection, PageTabs } from '@naturali/experts-ui/react';

/** A page of your own, laid out as the library's. */
const meta = {
  title: 'Building blocks/PageLayout',
  component: PageLayout,
  subcomponents: { PageSection, PageTabs },
  args: {
    title: 'Lisbon',
    eyebrow: 'Trip',
    description: 'Four nights in January.',
    breadcrumbs: [{ label: 'Trips', href: '#trips' }, { label: 'Lisbon' }],
    actions: (
      <button type="button" className="experts-button">
        Share
      </button>
    ),
    children: (
      <PageSection title="Flights" description="What you booked.">
        <p>LX-2049, on January 20.</p>
      </PageSection>
    ),
  },
} satisfies Meta<typeof PageLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TitleOnly: Story = {
  args: { eyebrow: undefined, description: undefined, breadcrumbs: undefined, actions: undefined },
};

const Tabs = () => {
  const [tab, setTab] = useState('flights');
  return (
    <>
      <PageTabs
        label="Trip"
        tabs={[
          { id: 'flights', label: 'Flights' },
          { id: 'hotels', label: 'Hotels' },
        ]}
        selected={tab}
        onSelect={setTab}
      />
      <p>{tab === 'flights' ? 'LX-2049, on January 20.' : 'Four nights downtown.'}</p>
    </>
  );
};

export const WithTabs: Story = { args: { children: <Tabs /> } };
