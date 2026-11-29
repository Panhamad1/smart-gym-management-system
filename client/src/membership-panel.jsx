import React, { useState } from 'react';
import { collection, doc } from 'firebase/firestore';
import { filterCustomers, customerReference, phoneHint } from './customer-data';
import { membershipStatus, planChoiceLabel, purchaseMembership, saveMembershipPlan, subscriptionCustomerName, subscriptionError, subscriptionRecordStatus, usd } from './subscription-data';
import { DEFAULT_MEMBERSHIP_PLANS } from './subscription-domain';
import { cambodiaDate } from './cambodia-day';

const blankPlan = { label: '', months: '1', price: '', active: true };

export function MembershipPanel({ db, staffId, customers, plans, states, subscriptions }) {
  const [view, setView] = useState('members');
  const [memberFilter, setMemberFilter] = useState('active');
  const [memberSearch, setMemberSearch] = useState('');
  const [planForm, setPlanForm] = useState(blankPlan);
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [method, setMethod] = useState('');
  const [received, setReceived] = useState(false);
  const [operationId, setOperationId] = useState(() => doc(collection(db, 'subscriptions')).id);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const planList = plans.records || [];
  const memberStates = states.records || [];
  const activePlans = planList.filter(plan => plan.active !== false);
  const selectedPlan = activePlans.find(plan => plan.id === selectedPlanId);
  const selectedState = memberStates.find(state => state.customerId === selectedCustomer?.id);
  const currentStatus = membershipStatus(selectedState);
  const matches = filterCustomers(customers, search).slice(0, 30);

  const today = cambodiaDate();
  const customerById = new Map(customers.map(customer => [customer.id, customer]));
  const memberRows = memberStates.map(state => {
    const customer = customerById.get(state.customerId);
    return { state, customer, status: customer ? membershipStatus(state, today) : 'archived' };
  });
  const counts = Object.fromEntries(['active', 'expired', 'upcoming'].map(status =>
    [status, memberRows.filter(row => row.status === status).length]));
  const filteredMembers = memberRows.filter(({ state, customer, status }) => {
    const query = memberSearch.trim().toLowerCase();
    const identity = [customer?.fullName, customer?.phone, state.customerId,
      customerReference(state.customerId, customers)].join(' ').toLowerCase();
    const digits = query.replace(/\D/g, '');
    const phoneMatches = digits.length >= 4 && String(customer?.phone || '').replace(/\D/g, '').includes(digits);
    return (memberFilter === 'all' || status === memberFilter) && (identity.includes(query) || phoneMatches);
  }).sort((a, b) => a.state.paidThroughExclusive.localeCompare(b.state.paidThroughExclusive));
  const displayDate = day => new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Phnom_Penh'
  }).format(new Date(day + 'T00:00:00+07:00'));

  async function savePlan(event) {
    event.preventDefault();
    const price = Number(planForm.price);
    const amountMinor = Math.round(price * 100);
    if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(amountMinor) ||
      Math.abs(price * 100 - amountMinor) > 0.00001) {
      setError('Price must be a nonnegative amount with at most two decimal places.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      await saveMembershipPlan(db, staffId, {
        label: planForm.label, months: Number(planForm.months), amountMinor,
        active: planForm.active
      }, editingPlanId);
      setPlanForm(blankPlan); setEditingPlanId(null);
      setMessage('Membership plan saved.');
    } catch (failure) {
      setError(subscriptionError(failure));
    } finally { setBusy(false); }
  }

  function choosePlan(plan) {
    setEditingPlanId(plan.id);
    setPlanForm({
      label: plan.label, months: String(plan.months),
      price: (plan.amountMinor / 100).toFixed(2), active: plan.active !== false
    });
    setError(''); setMessage('');
  }

  async function createStandardPlans() {
    if (planList.length > 0) return;
    setBusy(true); setError(''); setMessage('');
    try {
      for (const { label, months, amountMinor } of DEFAULT_MEMBERSHIP_PLANS) {
        await saveMembershipPlan(db, staffId, { label, months, amountMinor, active: true });
      }
      setMessage('Monthly and yearly plans created.');
    } catch (failure) { setError(subscriptionError(failure)); }
    finally { setBusy(false); }
  }

  async function purchase(event) {
    event.preventDefault();
    if (!selectedCustomer || !confirmedIdentity) {
      setError('Select and confirm the correct customer before purchase.'); return;
    }
    if (!selectedPlan) { setError('Select an active plan.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await purchaseMembership(db, staffId, {
        customerId: selectedCustomer.id, planId: selectedPlan.id,
        method, paymentReceived: received, operationId,
        expectedAmountMinor: selectedPlan.amountMinor, expectedMonths: selectedPlan.months
      });
      setMessage((result.duplicate ? 'Already recorded: ' : 'Recorded: ') + result.purpose +
        ' from ' + result.startDay + ' until ' + result.endDayExclusive +
        ' (end day excluded). Payment: ' + usd(result.amountMinor ?? selectedPlan.amountMinor) + '.');
      setOperationId(doc(collection(db, 'subscriptions')).id);
      setReceived(false); setMethod(''); setConfirmedIdentity(false);
    } catch (failure) { setError(subscriptionError(failure)); }
    finally { setBusy(false); }
  }

  if (plans.error || states.error || subscriptions.error) return (
    <section className="walk-in-panel" role="alert">
      <h1>Memberships</h1>
      <p className="walk-in-error">{plans.error || states.error || subscriptions.error}</p>
      <p>Review staff authorization and deployed Firestore security rules before using subscriptions.</p>
    </section>
  );

  return (
    <section className="walk-in-panel membership-page" aria-labelledby="membership-title">
      <h1 id="membership-title">Plans &amp; Subscriptions</h1>
      <p className="membership-intro">Check who has a membership, sell or renew coverage, and review payments.</p>
      <div className="membership-overview" aria-label="Membership summary">
        <div><span>Current members</span><strong>{states.records ? counts.active : '—'}</strong><small>Covered for gym entry today</small></div>
        <div><span>Expired memberships</span><strong>{states.records ? counts.expired : '—'}</strong><small>Payment needed to renew</small></div>
        <div><span>Upcoming memberships</span><strong>{states.records ? counts.upcoming : '—'}</strong><small>Coverage starts later</small></div>
      </div>
      <nav className="membership-tabs" aria-label="Subscription views">
        {[['members', 'Members'], ['purchase', 'Sell or renew'], ['plans', 'Plans'], ['history', 'History']].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => { setView(key); setError(''); setMessage(''); }}>{label}</button>
        ))}
      </nav>
      {error && <p role="alert" className="walk-in-error">{error}</p>}
      {message && <p role="status" className="walk-in-success">{message}</p>}
      {view === 'plans' && <section className="membership-section" aria-label="Manage membership plans">
      <h2>Membership plans</h2>
      <p>Standard prices: Monthly $50 for 1 calendar month. Yearly $550 for 12 calendar months.</p>
      {!plans.records && <p role="status">Loading plans…</p>}
      {plans.records && planList.length === 0 && (
        <div>
          <p>No plans saved yet. Monthly costs $50 and yearly costs $550.</p>
          <button type="button" disabled={busy} onClick={createStandardPlans}>Create monthly and yearly plans</button>
        </div>
      )}
      <ul className="walk-in-records">
        {planList.map(plan => (
          <li key={plan.id}>
            <span><strong>{plan.label}</strong> — {plan.months} month(s) — {usd(plan.amountMinor)}
              <small>{plan.active === false ? 'Inactive (cannot sell)' : 'Available'}</small></span>
            <button type="button" disabled={busy} onClick={() => choosePlan(plan)}>Edit plan</button>
          </li>
        ))}
      </ul>
      <form className="walk-in-form" onSubmit={savePlan}>
        <h2>{editingPlanId ? 'Edit plan' : 'Create a plan'}</h2>
        <fieldset disabled={busy}>
          <label htmlFor="plan-name">Name</label>
          <input id="plan-name" required maxLength={80} value={planForm.label}
            onChange={e => setPlanForm({ ...planForm, label: e.target.value })} />
          <label htmlFor="plan-months">Duration in calendar months</label>
          <input id="plan-months" type="number" required min="1" max="120" step="1" value={planForm.months}
            onChange={e => setPlanForm({ ...planForm, months: e.target.value })} />
          <label htmlFor="plan-price">Price (USD)</label>
          <input id="plan-price" required type="number" min="0" max="1000000" step="0.01" value={planForm.price}
            onChange={e => setPlanForm({ ...planForm, price: e.target.value })} />
          <label className="walk-in-confirm">
            <input type="checkbox" checked={planForm.active}
              onChange={e => setPlanForm({ ...planForm, active: e.target.checked })} /> Available for new purchases
          </label>
          <div className="walk-in-mode">
            <button type="submit" className="walk-in-primary">{busy ? 'Saving…' : editingPlanId ? 'Save plan changes' : 'Create plan'}</button>
            {editingPlanId && <button type="button" onClick={() => { setEditingPlanId(null); setPlanForm(blankPlan); }}>Cancel edit</button>}
          </div>
        </fieldset>
      </form>

      </section>}

      {view === 'purchase' && <section className="membership-section" aria-label="Sell or renew membership">
      <h2>Purchase or renew membership</h2>
      <p>Returning customers may have the same name or share a phone. Confirm the customer reference before charging.</p>
      <form className="walk-in-form" onSubmit={purchase}>
        <fieldset disabled={busy || !plans.records || !states.records}>
          <label htmlFor="member-search">Find customer by name, phone or reference</label>
          <input id="member-search" type="search" value={search}
            onChange={e => { setSearch(e.target.value); setSelectedCustomer(null); setConfirmedIdentity(false); }} />
          {selectedCustomer ? (
            <div>
              <p><strong>{selectedCustomer.fullName}</strong> — {customerReference(selectedCustomer.id, customers)}</p>
              <p>{phoneHint(selectedCustomer.phone)} · Membership: <strong>{currentStatus}</strong></p>
              {currentStatus === 'active' && <p>Renewal will start after current coverage expires: {selectedState.paidThroughExclusive}.</p>}
              <label className="walk-in-confirm">
                <input type="checkbox" checked={confirmedIdentity}
                  onChange={e => setConfirmedIdentity(e.target.checked)} /> I verified this customer's reference or contact details
              </label>
              <button type="button" onClick={() => { setSelectedCustomer(null); setConfirmedIdentity(false); }}>Choose another customer</button>
            </div>
          ) : search.trim() && (
            <ul className="walk-in-customer-results">
              {matches.length === 0 && <li>No matching customers.</li>}
              {matches.map(customer => (
                <li key={customer.id}>
                  <button type="button" onClick={() => { setSelectedCustomer(customer); setConfirmedIdentity(false); }}>
                    <strong>{customer.fullName}</strong><small>{customerReference(customer.id, customers)} · {phoneHint(customer.phone)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor="member-plan">Active plan</label>
          <select id="member-plan" required value={selectedPlanId} onChange={e => setSelectedPlanId(e.target.value)}>
            <option value="">Choose plan</option>
            {activePlans.map(plan => <option key={plan.id} value={plan.id}>{planChoiceLabel(plan)}</option>)}
          </select>
          <label htmlFor="member-pay-method">Payment method</label>
          <select id="member-pay-method" required value={method} onChange={e => setMethod(e.target.value)}>
            <option value="">Choose payment method</option>
            <option value="cash">Cash</option><option value="bank">Bank transfer</option>
          </select>
          <label className="walk-in-confirm">
            <input type="checkbox" checked={received} onChange={e => setReceived(e.target.checked)} />
            I actually received {selectedPlan ? usd(selectedPlan.amountMinor) : 'the payment'} and checked its amount
          </label>
          <button type="submit" className="walk-in-primary" disabled={busy || !selectedCustomer || !confirmedIdentity || !selectedPlan || !method || !received}>
            {busy ? 'Recording…' : 'Confirm payment and activate or renew'}
          </button>
        </fieldset>
      </form>

      </section>}

      {view === 'members' && <section className="membership-section" aria-labelledby="current-members-title">
        <div className="membership-section-heading">
          <div><h2 id="current-members-title">Members &amp; coverage</h2><p>Active members enter without another visit fee. Confirm their customer reference at check-in.</p></div>
          <button type="button" className="walk-in-primary" onClick={() => setView('purchase')}>Sell or renew membership</button>
        </div>
        <div className="membership-filters">
          <div><label htmlFor="coverage-search">Find a member</label>
            <input id="coverage-search" type="search" placeholder="Name, phone or reference" value={memberSearch} onChange={event => setMemberSearch(event.target.value)} /></div>
          <div><label htmlFor="coverage-status">Membership status</label>
            <select id="coverage-status" value={memberFilter} onChange={event => setMemberFilter(event.target.value)}>
              <option value="active">Current members</option><option value="expired">Expired</option>
              <option value="upcoming">Upcoming</option><option value="all">All records</option>
            </select></div>
        </div>
        {!states.records ? <p role="status">Loading membership status…</p> : <>
          <p className="membership-result-count">{filteredMembers.length} matching {filteredMembers.length === 1 ? 'member' : 'members'}</p>
          {filteredMembers.length === 0 && <div className="membership-empty"><strong>No members match this view.</strong><p>Try another status or search. New subscriptions appear here after payment is recorded.</p></div>}
          <ul className="membership-members">
            {filteredMembers.map(({ state, customer, status }) => {
              const daysLeft = Math.ceil((Date.parse(state.paidThroughExclusive + 'T00:00:00+07:00') - Date.parse(today + 'T00:00:00+07:00')) / 86400000);
              return <li key={state.customerId}>
                <div className="membership-member-identity"><strong>{customer?.fullName || 'Archived customer'}</strong>
                  <small>{customerReference(state.customerId, customers)} · {customer ? phoneHint(customer.phone) : 'Profile archived'}</small>
                  <span className={'membership-badge membership-badge-' + status}>{status === 'active' ? 'Active membership' : status.charAt(0).toUpperCase() + status.slice(1)}</span>
                </div>
                <div className="membership-member-dates"><small>Coverage starts</small><strong>{displayDate(state.coveredFromDay)}</strong><small>Expires on {displayDate(state.paidThroughExclusive)}</small></div>
                <div className="membership-member-action"><strong>{status === 'active' ? daysLeft + (daysLeft === 1 ? ' day remaining' : ' days remaining') : status === 'expired' ? 'Renew to restore coverage' : status === 'archived' ? 'Kept for history' : 'Coverage not active today'}</strong>
                  {customer && <button type="button" onClick={() => {
                    setSelectedCustomer(customer); setSearch(customer.fullName); setConfirmedIdentity(false);
                    setReceived(false); setMethod(''); setSelectedPlanId(''); setError(''); setMessage(''); setView('purchase');
                  }}>Purchase or renew</button>}
                </div>
              </li>;
            })}
          </ul>
          <p className="membership-date-note">Dates use Cambodia time. Coverage ends at the start of the expiry date. Archived customers are shown under All records and excluded from current members.</p>
        </>}
      </section>}

      {view === 'history' && <section className="membership-section" aria-label="Subscription purchase history">
      <h2>Purchase and renewal history</h2>
      {!subscriptions.records && <p role="status">Loading subscription history…</p>}
      {subscriptions.records?.length === 0 && <p className="membership-empty">No subscription purchases or renewals yet.</p>}
      <ul className="walk-in-records">
        {(subscriptions.records || []).slice().sort((a,b) => a.startDay.localeCompare(b.startDay) * -1).map(sub => (
          <li key={sub.id}><span>
            <strong>{subscriptionCustomerName(sub.customerId, customers)}</strong> — {sub.planName}
            <small>{sub.purpose} · {subscriptionRecordStatus(sub, cambodiaDate())} · {sub.startDay} to {sub.endDayExclusive}</small>
            <small>Purchase ID: {sub.id} · {usd(sub.amountMinor)}</small>
          </span></li>
        ))}
      </ul>
      </section>}
    </section>
  );
}
