"use client";

import { useId, useState } from "react";
import { TOURS, COPY } from "@/lib/content";

/*
  The enquiry form (issue #8, ADR 0002). Lead capture, not a booking engine:
  there is no backend in v1 — the form validates, then shows a confirmation state
  ("We'll reply on WhatsApp or email"). No data is sent anywhere yet; wiring the
  form to a real inbox is a pre-launch open item.

  Fields: full name, email, phone/WhatsApp, tour of interest (a select with a
  "not sure yet" option), preferred dates (a date input with a "flexible" option),
  group size, message. Validation is client-side; every error shows under its
  own field and marks the input aria-invalid with aria-describedby pointing at it.
*/

const COPY_FORM = COPY.contact.form;

const NOT_SURE = "not-sure";

type Errors = {
  name?: string;
  email?: string;
  phone?: string;
  tour?: string;
  dates?: string;
  groupSize?: string;
  message?: string;
};

function validate(
  values: {
    name: string;
    email: string;
    phone: string;
    tour: string;
    date: string;
    flexible: boolean;
    groupSize: string;
    message: string;
  }
) {
  const next: Errors = {};
  if (!values.name.trim()) next.name = COPY_FORM.errors.nameRequired;
  const email = values.email.trim();
  if (!email) next.email = COPY_FORM.errors.emailRequired;
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = COPY_FORM.errors.emailInvalid;
  // phone is optional but must look like a phone/WhatsApp number if given
  const phone = values.phone.trim();
  if (phone && !/^[+\d][\d\s().-]{6,}$/.test(phone)) next.phone = COPY_FORM.errors.phoneInvalid;
  if (!values.tour) next.tour = COPY_FORM.errors.tourRequired;
  if (!values.flexible && !values.date) next.dates = COPY_FORM.errors.datesRequired;
  const size = Number(values.groupSize);
  if (!values.groupSize.trim()) next.groupSize = COPY_FORM.errors.groupSizeRequired;
  else if (!Number.isInteger(size) || size < 1 || size > 20)
    next.groupSize = COPY_FORM.errors.groupSizeInvalid;
  if (!values.message.trim()) next.message = COPY_FORM.errors.messageRequired;
  else if (values.message.trim().length < 10) next.message = COPY_FORM.errors.messageTooShort;
  return next;
}

export default function EnquiryForm() {
  const formId = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [tour, setTour] = useState("");
  const [date, setDate] = useState("");
  const [flexible, setFlexible] = useState(false);
  const [groupSize, setGroupSize] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState(false);

  const values = { name, email, phone, tour, date, flexible, groupSize, message };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = validate(values);
    setErrors(next);
    if (Object.keys(next).length === 0) setSent(true);
  };

  const reset = () => {
    setName("");
    setEmail("");
    setPhone("");
    setTour("");
    setDate("");
    setFlexible(false);
    setGroupSize("");
    setMessage("");
    setErrors({});
    setSent(false);
  };

  if (sent) {
    return (
      <div className="enquiry-confirm" role="status" data-enquiry-confirmation="">
        <p className="t-label">{COPY_FORM.confirmKicker}</p>
        <h2>{COPY_FORM.confirmTitle}</h2>
        <p>{COPY_FORM.confirmBody}</p>
        <button type="button" className="btn btn--secondary" onClick={reset}>
          {COPY_FORM.sendAnother}
        </button>
      </div>
    );
  }

  return (
    <form className="enquiry" noValidate onSubmit={handleSubmit} data-enquiry-form="" aria-labelledby="enquiry-h">
      <div className="enquiry__grid">
        <div className="enquiry__field">
          <label htmlFor={`${formId}-name`}>{COPY_FORM.labels.name}</label>
          <input
            id={`${formId}-name`}
            name="name"
            type="text"
            autoComplete="name"
            required
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? `${formId}-name-error` : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {errors.name && (
            <p className="enquiry__error" id={`${formId}-name-error`} role="alert">
              {errors.name}
            </p>
          )}
        </div>
        <div className="enquiry__field">
          <label htmlFor={`${formId}-email`}>{COPY_FORM.labels.email}</label>
          <input
            id={`${formId}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? `${formId}-email-error` : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {errors.email && (
            <p className="enquiry__error" id={`${formId}-email-error`} role="alert">
              {errors.email}
            </p>
          )}
        </div>
        <div className="enquiry__field">
          <label htmlFor={`${formId}-phone`}>{COPY_FORM.labels.phone}</label>
          <input
            id={`${formId}-phone`}
            name="phone"
            type="tel"
            autoComplete="tel"
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? `${formId}-phone-error` : undefined}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          {errors.phone && (
            <p className="enquiry__error" id={`${formId}-phone-error`} role="alert">
              {errors.phone}
            </p>
          )}
        </div>
        <div className="enquiry__field">
          <label htmlFor={`${formId}-tour`}>{COPY_FORM.labels.tour}</label>
          <select
            id={`${formId}-tour`}
            name="tour"
            required
            aria-invalid={!!errors.tour}
            aria-describedby={errors.tour ? `${formId}-tour-error` : undefined}
            value={tour}
            onChange={(e) => setTour(e.target.value)}
          >
            <option value="">{COPY_FORM.tourPlaceholder}</option>
            {TOURS.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.name}
              </option>
            ))}
            <option value={NOT_SURE}>{COPY_FORM.notSureOption}</option>
          </select>
          {errors.tour && (
            <p className="enquiry__error" id={`${formId}-tour-error`} role="alert">
              {errors.tour}
            </p>
          )}
        </div>
        <div className="enquiry__field">
          <label htmlFor={`${formId}-groupSize`}>{COPY_FORM.labels.groupSize}</label>
          <input
            id={`${formId}-groupSize`}
            name="groupSize"
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            step={1}
            required
            aria-invalid={!!errors.groupSize}
            aria-describedby={errors.groupSize ? `${formId}-groupSize-error` : undefined}
            value={groupSize}
            onChange={(e) => setGroupSize(e.target.value)}
          />
          {errors.groupSize && (
            <p className="enquiry__error" id={`${formId}-groupSize-error`} role="alert">
              {errors.groupSize}
            </p>
          )}
        </div>
        <div className="enquiry__field">
          <label htmlFor={`${formId}-date`}>{COPY_FORM.labels.dates}</label>
          <input
            id={`${formId}-date`}
            name="date"
            type="date"
            required={!flexible}
            disabled={flexible}
            aria-invalid={!!errors.dates}
            aria-describedby={errors.dates ? `${formId}-dates-error` : undefined}
            value={flexible ? "" : date}
            onChange={(e) => setDate(e.target.value)}
          />
          <label className="enquiry__flexible" htmlFor={`${formId}-flexible`}>
            <input
              id={`${formId}-flexible`}
              name="flexible"
              type="checkbox"
              checked={flexible}
              onChange={(e) => {
                setFlexible(e.target.checked);
                if (e.target.checked) setDate("");
              }}
            />
            <span>{COPY_FORM.flexibleOption}</span>
          </label>
          {errors.dates && (
            <p className="enquiry__error" id={`${formId}-dates-error`} role="alert">
              {errors.dates}
            </p>
          )}
        </div>
        <div className="enquiry__field enquiry__field--wide">
          <label htmlFor={`${formId}-message`}>{COPY_FORM.labels.message}</label>
          <textarea
            id={`${formId}-message`}
            name="message"
            rows={5}
            required
            aria-invalid={!!errors.message}
            aria-describedby={errors.message ? `${formId}-message-error` : undefined}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          {errors.message && (
            <p className="enquiry__error" id={`${formId}-message-error`} role="alert">
              {errors.message}
            </p>
          )}
        </div>
      </div>
      <p className="enquiry__note">{COPY_FORM.note}</p>
      <button type="submit" className="btn btn--primary">
        {COPY_FORM.submit}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={24} height={24} aria-hidden="true">
          <path d="m3 11 18-8-8 18-2.5-7.5L3 11z" />
        </svg>
      </button>
    </form>
  );
}
