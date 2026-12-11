import React, { useState } from 'react';
import { submitOrder } from '../utils/api.js';
import { formatFullModelName } from '../utils/math.js';

export default function CheckoutModal({ model, paintIndex, wheelIndex, interiorIndex, onClose }) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);

  const paint = model.paints[paintIndex];
  const wheelName = model.wheels[wheelIndex];
  const interior = model.interiors[interiorIndex];
  const fullName = formatFullModelName(model);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!customerName.trim() || !customerEmail.trim()) {
      setError('Please enter your name and email address.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitOrder({
        modelId: model.id,
        paintIndex,
        wheelIndex,
        interiorIndex,
        totalPrice: model.priceNum,
        customerName,
        customerEmail,
        notes,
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
          <div><strong>Colour:</strong> {paint.name}</div>
          <div><strong>Wheels:</strong> {wheelName} ({model.wheelSub})</div>
          <div><strong>Interior:</strong> {interior.name}{interior.sub ? ` — ${interior.sub}` : ''}</div>
          <div><strong>Estimated Price:</strong> {model.price}</div>
        </div>

        {order ? (
          <div className="order-confirm">
            <div className="sc-lbl">Order Reference</div>
            <div className="order-code">{order.orderCode}</div>
            <p style={{ fontSize: '13px', color: '#5b524f', marginBottom: '20px' }}>
              Thank you, {order.customerName}. Your configuration has been saved under{' '}
              <strong>{order.customerEmail}</strong>.
            </p>
            <button className="modal-submit" type="button" onClick={onClose}>
              Return to Summary
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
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
              {submitting ? 'Submitting...' : `Reserve Build · ${model.price}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
