import React, { useState } from 'react';
import { submitOrder } from '../utils/api.js';
import {
  computeBuildPricing,
  computeMonthlyEstimate,
  formatCurrency,
  formatFullModelName,
  formatOptionDelta,
} from '../utils/math.js';

export default function CheckoutModal({ model, paintIndex, wheelIndex, interiorIndex, onClose }) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [plan, setPlan] = useState('cash'); // 'cash' | 'lease' | 'finance'
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);

  const paint = model.paints[paintIndex];
  const wheelName = model.wheels[wheelIndex];
  const interior = model.interiors[interiorIndex];
  const fullName = formatFullModelName(model);
  const pricing = computeBuildPricing(model, paintIndex, wheelIndex, interiorIndex);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!customerName.trim() || !customerEmail.trim()) {
      setError('Please enter your name and email address.');
      return;
    }
    setSubmitting(true);
    try {
      const planNote =
        plan === 'lease'
          ? `[36-mo Lease ~${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'lease'))}/mo]`
          : plan === 'finance'
          ? `[60-mo Finance ~${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'finance'))}/mo]`
          : '[Cash Purchase]';
      const created = await submitOrder({
        modelId: model.id,
        paintIndex,
        wheelIndex,
        interiorIndex,
        totalPrice: pricing.totalPrice,
        customerName,
        customerEmail,
        notes: [planNote, notes.trim()].filter(Boolean).join(' '),
      });
      setOrder(created);
    } catch (err) {
      setError(err.message || 'Could not complete reservation.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-hdr">
          <div>
            <div className="sc-lbl">{order ? 'Reservation Confirmed' : 'Build Reservation'}</div>
            <div className="modal-title">{fullName}</div>
          </div>
          <button className="modal-close" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-summary">
          <div>
            <strong>Base MSRP:</strong> {formatCurrency(pricing.basePrice)}
          </div>
          <div>
            <strong>Colour:</strong> {paint.name} ({formatOptionDelta(pricing.paintPrice)})
          </div>
          <div>
            <strong>Wheels:</strong> {wheelName} ({formatOptionDelta(pricing.wheelPrice)})
          </div>
          <div>
            <strong>Interior:</strong> {interior.name} ({formatOptionDelta(pricing.interiorPrice)})
          </div>
          <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid #dcd5d1' }}>
            <strong>Total Configured Price:</strong> {formatCurrency(pricing.totalPrice)}
          </div>
        </div>

        {order ? (
          <div className="order-confirm">
            <div className="sc-lbl">Order Reference</div>
            <div className="order-code">{order.orderCode}</div>
            <p style={{ fontSize: '13px', color: '#5b524f', marginBottom: '20px' }}>
              Thank you, {order.customerName}. Your configuration ({formatCurrency(order.totalPrice)}) has been
              saved under <strong>{order.customerEmail}</strong>.
            </p>
            <button className="modal-submit" type="button" onClick={onClose}>
              Return to Summary
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="modal-field">
              <label>Preferred Purchase Plan</label>
              <div className="fin-pills" style={{ width: '100%' }}>
                {[
                  ['cash', 'Cash'],
                  ['lease', `Lease · ${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'lease'))}/mo`],
                  ['finance', `Finance · ${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'finance'))}/mo`],
                ].map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    style={{ flex: 1 }}
                    className={`fin-pill${plan === key ? ' active' : ''}`}
                    onClick={() => setPlan(key)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="modal-field">
              <label htmlFor="custName">Full Name</label>
              <input
                id="custName"
                type="text"
                placeholder="Alex Morgan"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </div>
            <div className="modal-field">
              <label htmlFor="custEmail">Email Address</label>
              <input
                id="custEmail"
                type="email"
                placeholder="alex@example.com"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                required
              />
            </div>
            <div className="modal-field">
              <label htmlFor="custNotes">Delivery / Notes (Optional)</label>
              <textarea
                id="custNotes"
                rows={2}
                placeholder="Preferred dealership or delivery timeframe"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            {error && <div className="modal-err">{error}</div>}
            <button className="modal-submit" type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : `Reserve Build · ${formatCurrency(pricing.totalPrice)}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
