import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/shared/modal';
import { recordExternalStripeRefund, type RecordExternalRefundPayload } from '@/features/refunds/api';

const button = 'rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-50';
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Request failed. Please try again.');

export function RecordExternalRefundModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	const queryClient = useQueryClient();
	const [orderId, setOrderId] = useState('');
	const [refundType, setRefundType] = useState<'full' | 'partial'>('full');
	const [amount, setAmount] = useState<string>('');
	const [taxPortion, setTaxPortion] = useState<string>('');
	const [organizerNetDeduction, setOrganizerNetDeduction] = useState<string>('');
	const [stripeRefundId, setStripeRefundId] = useState('');
	const [method, setMethod] = useState('stripe');
	const [externalReference, setExternalReference] = useState('');
	const [evidenceUrl, setEvidenceUrl] = useState('');
	const [reason, setReason] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [success, setSuccess] = useState('');

	const closeModal = () => {
		if (busy) return;
		setError('');
		setSuccess('');
		setTaxPortion('');
		onClose();
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!orderId.trim()) {
			setError('Order ID is required.');
			return;
		}
		const numAmount = Number(amount);
		if (!Number.isFinite(numAmount) || numAmount <= 0) {
			setError('Please enter a valid positive refund amount.');
			return;
		}
		const parsedTaxPortion = taxPortion.trim() === '' ? undefined : Number(taxPortion);
		if (parsedTaxPortion !== undefined && (!Number.isFinite(parsedTaxPortion) || parsedTaxPortion < 0 || parsedTaxPortion > numAmount)) {
			setError('Tax portion must be zero or more and cannot exceed the refund amount.');
			return;
		}
		if (reason.trim().length < 5) {
			setError('Reason must be at least 5 characters for auditing.');
			return;
		}

		const parsedOrganizerDeduction =
			refundType === 'partial' && organizerNetDeduction.trim() !== '' ? Number(organizerNetDeduction) : undefined;
		if (parsedOrganizerDeduction !== undefined && (!Number.isFinite(parsedOrganizerDeduction) || parsedOrganizerDeduction < 0)) {
			setError('Organizer net deduction must be zero or a positive number.');
			return;
		}

		setBusy(true);
		setError('');
		try {
			const payload: RecordExternalRefundPayload = {
				orderId: orderId.trim(),
				refundType,
				amount: numAmount,
				...(parsedTaxPortion !== undefined ? { taxPortion: parsedTaxPortion } : {}),
				...(parsedOrganizerDeduction !== undefined ? { organizerNetDeduction: parsedOrganizerDeduction } : {}),
				stripeRefundId: stripeRefundId.trim() || undefined,
				externalReference: externalReference.trim() || undefined,
				method,
				evidenceUrl: evidenceUrl.trim() || undefined,
				reason: reason.trim(),
			};

			const result = await recordExternalStripeRefund(payload);
			setSuccess(`Refund ${result.id} successfully recorded and reconciled with ledger!`);
			setTaxPortion('');
			await queryClient.invalidateQueries({ queryKey: ['refund-requests'] });
			await queryClient.invalidateQueries({ queryKey: ['ticket-orders'] });
			await queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
			setTimeout(() => {
				setSuccess('');
				onClose();
			}, 1800);
		} catch (err) {
			setError(errorText(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Modal
			open={open}
			onClose={closeModal}
			title="Record External / Stripe Refund"
			description="Manually reconcile a refund that was issued directly in Stripe Dashboard or via external payment. This automatically deducts the organizer's balance and keeps audit ledgers consistent."
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
				{success ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 font-medium">{success}</p> : null}

				<div>
					<label className="block text-sm font-medium text-slate-700 mb-1">
						Order ID <span className="text-red-500">*</span>
					</label>
					<input
						className={input}
						placeholder="e.g. 7c9e6679-7425-40de-944b-e07fc1f90ae7"
						value={orderId}
						disabled={busy}
						onChange={(e) => setOrderId(e.target.value)}
						required
					/>
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div>
						<label className="block text-sm font-medium text-slate-700 mb-1">Refund Type</label>
						<select
							className={input}
							value={refundType}
							disabled={busy}
							onChange={(e) => setRefundType(e.target.value as 'full' | 'partial')}
						>
							<option value="full">Full Order Refund</option>
							<option value="partial">Partial Refund</option>
						</select>
					</div>

					<div>
						<label className="block text-sm font-medium text-slate-700 mb-1">
							Refund Amount (order currency) <span className="text-red-500">*</span>
						</label>
						<input
							type="number"
							step="0.01"
							min="0.01"
							className={input}
							placeholder="e.g. 50.00"
							value={amount}
							disabled={busy}
							onChange={(e) => setAmount(e.target.value)}
							required
						/>
					</div>
				</div>

				{refundType === 'partial' ? (
					<div>
						<label className="block text-sm font-medium text-slate-700 mb-1">
							Organizer Net Deduction ($) <span className="text-slate-400 font-normal">(Optional)</span>
						</label>
						<input
							type="number"
							step="0.01"
							min="0"
							className={input}
							placeholder="Defaults to refunded ticket/subtotal amount (up to organizer net)"
							value={organizerNetDeduction}
							disabled={busy}
							onChange={(e) => setOrganizerNetDeduction(e.target.value)}
						/>
						<p className="mt-1 text-xs text-slate-500">
							Leave blank to deduct the refunded amount from organizer net directly (without prorating buyer-paid fees).
						</p>
					</div>
				) : null}

				<div>
					<label className="block text-sm font-medium text-slate-700 mb-1">
						Tax portion included in refund <span className="text-slate-400 font-normal">(Optional; leave blank if unknown)</span>
					</label>
					<input
						type="number"
						step="0.01"
						min="0"
						max={amount || undefined}
						className={input}
						placeholder="Enter the refunded tax in the order currency"
						value={taxPortion}
						disabled={busy}
						onChange={(e) => setTaxPortion(e.target.value)}
					/>
					<p className="mt-1 text-xs text-slate-500">Use the tax amount shown on the payment/refund receipt. Leaving it blank marks tax refunded as unknown in tax reports.</p>
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div>
						<label className="block text-sm font-medium text-slate-700 mb-1">Method</label>
						<select
							className={input}
							value={method}
							disabled={busy}
							onChange={(e) => setMethod(e.target.value)}
						>
							<option value="stripe">Stripe Dashboard</option>
							<option value="bank_transfer">Bank Wire / Transfer</option>
							<option value="cash">Cash / In-person</option>
							<option value="other">Other External</option>
						</select>
					</div>

					<div>
						<label className="block text-sm font-medium text-slate-700 mb-1">
							Stripe Refund ID (Optional)
						</label>
						<input
							className={input}
							placeholder="re_1N... from Stripe"
							value={stripeRefundId}
							disabled={busy}
							onChange={(e) => setStripeRefundId(e.target.value)}
						/>
					</div>
				</div>

				<div>
					<label className="block text-sm font-medium text-slate-700 mb-1">
						External Reference / Transaction ID (Optional)
					</label>
					<input
						className={input}
						placeholder="e.g. Wire confirmation number or bank ref"
						value={externalReference}
						disabled={busy}
						onChange={(e) => setExternalReference(e.target.value)}
					/>
				</div>

				<div>
					<label className="block text-sm font-medium text-slate-700 mb-1">
						Evidence / Receipt Document URL (Optional)
					</label>
					<input
						className={input}
						placeholder="https://... or upload link to Stripe receipt/screenshot"
						value={evidenceUrl}
						disabled={busy}
						onChange={(e) => setEvidenceUrl(e.target.value)}
					/>
				</div>

				<div>
					<label className="block text-sm font-medium text-slate-700 mb-1">
						Administrative Reason / Audit Note <span className="text-red-500">*</span>
					</label>
					<textarea
						className={input}
						rows={2}
						placeholder="e.g. Customer requested refund directly in Stripe due to duplicate charge."
						value={reason}
						disabled={busy}
						onChange={(e) => setReason(e.target.value)}
						required
					/>
				</div>

				<div className="flex justify-end gap-3 pt-2">
					<button
						type="button"
						className={button}
						disabled={busy}
						onClick={closeModal}
					>
						Cancel
					</button>
					<button
						type="submit"
						className={`${button} bg-indigo-600 text-white border-transparent hover:bg-indigo-700`}
						disabled={busy}
					>
						{busy ? 'Recording...' : 'Record & Reconcile Refund'}
					</button>
				</div>
			</form>
		</Modal>
	);
}
