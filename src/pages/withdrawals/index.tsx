import { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Clock3, DollarSign, Plus, Send, XCircle } from 'lucide-react';
import { DataTable, type ColumnDef } from '@/components/shared/data-table';
import { MetricCard } from '@/components/shared/metric-card';
import { Modal } from '@/components/shared/modal';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { useToast } from '@/components/shared/toast-provider';
import type { WithdrawalRequest } from '@/features/withdrawals/api';
import {
	useAdminOrganizations,
	useAdminOrganizerBalance,
	useApproveWithdrawalRequest,
	useMarkWithdrawalRequestPaid,
	usePayWithdrawalRequest,
	useRecordAdminManualTransfer,
	useRejectWithdrawalRequest,
	useStripeBalance,
	useWithdrawalRequests,
} from '@/features/withdrawals/hooks';
import { currency, formatDate } from '@/lib/utils';

type ReviewMode = 'approve' | 'reject' | 'pay' | 'mark_paid';

export function WithdrawalsPage() {
	const { push: pushToast } = useToast();
	const { data: requests = [], isLoading } = useWithdrawalRequests();
	const stripeBalance = useStripeBalance();
	const approve = useApproveWithdrawalRequest();
	const reject = useRejectWithdrawalRequest();
	const pay = usePayWithdrawalRequest();
	const markPaid = useMarkWithdrawalRequestPaid();
	const recordManualTransfer = useRecordAdminManualTransfer();
	const [selected, setSelected] = useState<WithdrawalRequest | null>(null);
	const [reviewMode, setReviewMode] = useState<ReviewMode | null>(null);
	const [note, setNote] = useState('');
	const [manualMethod, setManualMethod] = useState('stripe_manual');
	const [manualReference, setManualReference] = useState('');
	const [manualAmountPaid, setManualAmountPaid] = useState('');

	const [showManualTransferModal, setShowManualTransferModal] = useState(false);
	const [transferOrgId, setTransferOrgId] = useState('');
	const [transferEventId, setTransferEventId] = useState('');
	const [transferAmount, setTransferAmount] = useState('');
	const [transferMethod, setTransferMethod] = useState('stripe_manual');
	const [transferReference, setTransferReference] = useState('');
	const [transferNote, setTransferNote] = useState('');
	const [transferAllowPending, setTransferAllowPending] = useState(true);

	const organizationsQuery = useAdminOrganizations(showManualTransferModal);
	const orgBalanceQuery = useAdminOrganizerBalance(showManualTransferModal ? transferOrgId : undefined);
	const sortedOrgs = [...(organizationsQuery.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
	const selectedOrgBalance = orgBalanceQuery.data;
	const selectedEventBalance = transferEventId
		? selectedOrgBalance?.byEvent?.find((ev) => ev.eventId === transferEventId)
		: undefined;

	useEffect(() => {
		if (!showManualTransferModal || !selectedOrgBalance) return;
		if (selectedEventBalance) {
			const suggested = Number(selectedEventBalance.available || 0) + (transferAllowPending ? Number(selectedEventBalance.pending || 0) : 0);
			setTransferAmount(suggested > 0 ? suggested.toFixed(2) : '');
		} else if (!transferEventId) {
			const suggested = Number(selectedOrgBalance.available || 0) + (transferAllowPending ? Number(selectedOrgBalance.pending || 0) : 0);
			setTransferAmount(suggested > 0 ? suggested.toFixed(2) : '');
		}
	}, [showManualTransferModal, transferOrgId, transferEventId, selectedOrgBalance, selectedEventBalance, transferAllowPending]);

	const pending = requests.filter((request) => request.status === 'pending_review');
	const approved = requests.filter((request) => request.status === 'approved');
	const paid = requests.filter((request) => request.status === 'paid');
	const pendingAmount = pending.reduce((sum, request) => sum + Number(request.amount || 0), 0);
	const paidAmount = paid.reduce((sum, request) => sum + Number(request.amount || 0), 0);
	const stripeAvailable = sumStripeBalance(stripeBalance.data?.available);
	const stripePending = sumStripeBalance(stripeBalance.data?.pending);
	const stripeConnectReserved = sumStripeBalance(stripeBalance.data?.connectReserved);

	const columns: ColumnDef<WithdrawalRequest>[] = [
		{
			key: 'createdAt',
			header: 'Requested',
			render: (row) => formatDate(row.createdAt),
			searchValue: (row) => row.createdAt,
			sortValue: (row) => new Date(row.createdAt),
		},
		{
			key: 'organization',
			header: 'Payee / Event',
			render: (row) => (
				<div>
					<p className='font-medium text-slate-900'>{row.organization?.name ?? 'Payee'}</p>
					<div className='flex items-center gap-1.5'>
						<span className='text-xs font-medium text-indigo-600'>{isInfluencerWithdrawal(row) ? 'Influencer' : 'Organizer'}</span>
						{Boolean(row.event?.title || (row.metadata?.eventTitle as string)) ? (
							<>
								<span className='text-slate-300'>•</span>
								<span className='text-xs font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded'>
									{row.event?.title || (row.metadata?.eventTitle as string)}
								</span>
							</>
						) : (
							<>
								<span className='text-slate-300'>•</span>
								<span className='text-xs text-slate-400'>All Events</span>
							</>
						)}
					</div>
					<p className='text-xs text-slate-500'>{row.organization?.contactEmail ?? row.requestedByEmail ?? 'No email'}</p>
				</div>
			),
			searchValue: (row) => `${row.organization?.name ?? ''} ${row.organization?.contactEmail ?? ''} ${row.event?.title ?? ''}`,
			sortValue: (row) => row.organization?.name ?? '',
		},
		{
			key: 'amount',
			header: 'Amount',
			render: (row) => <div><div>{currency(row.amount, row.currency)}</div><div className='text-xs text-slate-500'>{withdrawalTypeLabel(row)}</div></div>,
			searchValue: (row) => String(row.amount),
			sortValue: (row) => Number(row.amount || 0),
		},
		{
			key: 'snapshot',
			header: 'Available snapshot',
			render: (row) => currency(row.availableBalanceSnapshot, row.currency),
			searchValue: (row) => String(row.availableBalanceSnapshot),
			sortValue: (row) => Number(row.availableBalanceSnapshot || 0),
		},
		{
			key: 'status',
			header: 'Status',
			render: (row) => <StatusBadge value={row.status} />,
			searchValue: (row) => row.status,
			sortValue: (row) => row.status,
		},
		{
			key: 'actions',
			header: 'Actions',
			sortable: false,
			render: (row) => (
				<div className='flex flex-wrap items-center gap-2'>
					<button className='rounded-lg px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50' onClick={() => setSelected(row)}>
						View
					</button>
					{['pending_review', 'failed'].includes(row.status) ? (
						<button className='rounded-lg px-2 py-1 text-sm font-medium text-emerald-600 hover:bg-emerald-50' onClick={() => openReview(row, 'approve')}>
							Approve
						</button>
					) : null}
					{['pending_review', 'approved', 'failed'].includes(row.status) ? (
						<button className='rounded-lg px-2 py-1 text-sm font-medium text-indigo-600 hover:bg-indigo-50' onClick={() => openReview(row, 'pay')}>
							Pay
						</button>
					) : null}
					{['pending_review', 'approved', 'failed'].includes(row.status) ? (
						<button className='rounded-lg px-2 py-1 text-sm font-medium text-teal-700 hover:bg-teal-50' onClick={() => openReview(row, 'mark_paid')}>
							Mark paid
						</button>
					) : null}
					{['pending_review', 'approved', 'failed'].includes(row.status) ? (
						<button className='rounded-lg px-2 py-1 text-sm font-medium text-red-600 hover:bg-red-50' onClick={() => openReview(row, 'reject')}>
							Reject
						</button>
					) : null}
				</div>
			),
		},
	];

	function openReview(request: WithdrawalRequest, mode: ReviewMode) {
		setSelected(request);
		setReviewMode(mode);
		setNote('');
		setManualMethod('stripe_manual');
		setManualReference('');
		const defaultNet = Number(request.netAmount ?? (Number(request.amount || 0) - Number(request.feeAmount || 0)));
		setManualAmountPaid(defaultNet > 0 ? defaultNet.toFixed(2) : String(request.amount || ''));
	}

	async function submitReview() {
		if (!selected || !reviewMode) return;
		try {
			if (reviewMode === 'approve') {
				await approve.mutateAsync({ id: selected.id, note });
				pushToast({ title: 'Withdrawal approved', description: 'The withdrawal request has been approved for payout.', variant: 'success' });
			} else if (reviewMode === 'reject') {
				await reject.mutateAsync({ id: selected.id, note });
				pushToast({ title: 'Withdrawal rejected', description: 'The withdrawal request has been rejected.' });
			} else if (reviewMode === 'mark_paid') {
				const parsedPaid = Number(manualAmountPaid);
				await markPaid.mutateAsync({
					id: selected.id,
					payload: {
						method: manualMethod,
						reference: manualReference.trim() || undefined,
						note: note.trim() || undefined,
						...(Number.isFinite(parsedPaid) && parsedPaid > 0 ? { amountPaid: parsedPaid } : {}),
					},
				});
				pushToast({ title: 'Marked as paid', description: 'Manual payout recorded and deducted from organizer & event balances.', variant: 'success' });
			} else {
				await pay.mutateAsync(selected.id);
				pushToast({ title: 'Payout released', description: 'Transfer was initiated successfully.', variant: 'success' });
			}
			setSelected(null);
			setReviewMode(null);
			setNote('');
			setManualReference('');
		} catch (error: any) {
			const message = error?.response?.data?.message || error?.message || 'Failed to process withdrawal action.';
			pushToast({
				title: reviewMode === 'pay' ? 'Payment failed' : reviewMode === 'mark_paid' ? 'Mark paid failed' : reviewMode === 'approve' ? 'Approval failed' : 'Rejection failed',
				description: Array.isArray(message) ? message.join(', ') : String(message),
				variant: 'error',
			});
		}
	}

	async function submitManualTransfer() {
		const amount = Number(transferAmount);
		if (!transferOrgId || !Number.isFinite(amount) || amount <= 0) {
			pushToast({ title: 'Invalid manual transfer', description: 'Select an organization and enter an amount greater than 0.', variant: 'error' });
			return;
		}
		try {
			await recordManualTransfer.mutateAsync({
				organizationId: transferOrgId,
				...(transferEventId ? { eventId: transferEventId } : {}),
				amount,
				method: transferMethod,
				reference: transferReference.trim() || undefined,
				note: transferNote.trim() || undefined,
				allowPending: transferAllowPending,
			});
			pushToast({
				title: 'Manual transfer recorded',
				description: `${currency(amount, selectedOrgBalance?.currency || 'USD')} recorded and reflected in Sales and Account balances.`,
				variant: 'success',
			});
			setShowManualTransferModal(false);
			setTransferOrgId('');
			setTransferEventId('');
			setTransferAmount('');
			setTransferReference('');
			setTransferNote('');
		} catch (error: any) {
			const message = error?.response?.data?.message || error?.message || 'Unable to record manual transfer.';
			pushToast({
				title: 'Manual transfer failed',
				description: Array.isArray(message) ? message.join(', ') : String(message),
				variant: 'error',
			});
		}
	}

	const busy = approve.isPending || reject.isPending || pay.isPending || markPaid.isPending;

	return (
		<section className='space-y-6'>
			<PageHeader
				title='Withdrawals'
				description='Review organizer and influencer withdrawal requests, check available balance snapshots, and release approved payouts.'
				action={
					<button
						type='button'
						onClick={() => setShowManualTransferModal(true)}
						className='inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-slate-800'
					>
						<Plus size={16} />
						Record manual transfer
					</button>
				}
			/>
			<div className='grid gap-5 md:grid-cols-2 xl:grid-cols-4'>
				<MetricCard title='Pending Review' value={String(pending.length)} helper={currency(pendingAmount)} icon={<Clock3 size={22} />} />
				<MetricCard
					title='Stripe Available'
					value={currency(stripeAvailable)}
					helper={
						stripeBalance.isLoading
							? 'Loading Stripe balance'
							: stripeConnectReserved > 0
								? `Connect reserved: ${currency(stripeConnectReserved)}`
								: 'Platform transfer balance'
					}
					icon={<DollarSign size={22} />}
				/>
				<MetricCard title='Stripe Pending' value={currency(stripePending)} helper='Not yet available for transfer' icon={<Clock3 size={22} />} />
				<MetricCard title='Paid Requests' value={String(paid.length)} helper={currency(paidAmount)} icon={<Send size={22} />} />
			</div>

			<DataTable
				rows={requests}
				columns={columns}
				pageSize={10}
				searchPlaceholder='Search withdrawals by organizer, status, email, or amount'
				actions={<div className='rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-500'>{isLoading ? 'Loading...' : `${requests.length} requests`}</div>}
			/>

			<Modal
				open={Boolean(selected)}
				onClose={() => {
					setSelected(null);
					setReviewMode(null);
					setNote('');
				}}
				title={
					reviewMode === 'mark_paid'
						? 'Record manual payout'
						: reviewMode
							? `${reviewMode === 'pay' ? 'Pay' : reviewMode === 'approve' ? 'Approve' : 'Reject'} withdrawal`
							: 'Withdrawal details'
				}
				description={selected ? `${selected.organization?.name ?? 'Payee'} requested ${currency(selected.amount, selected.currency)}` : undefined}
				footer={
					reviewMode && selected ? (
						<>
							<button className='rounded-xl border border-slate-200 px-4 py-2 text-sm' onClick={() => setReviewMode(null)}>
								Cancel
							</button>
							<button
								disabled={busy}
								className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white ${
									reviewMode === 'reject'
										? 'bg-red-600'
										: reviewMode === 'pay'
											? 'bg-indigo-600'
											: reviewMode === 'mark_paid'
												? 'bg-teal-700'
												: 'bg-emerald-600'
								}`}
								onClick={submitReview}>
								{reviewMode === 'reject' ? (
									<XCircle size={16} />
								) : reviewMode === 'pay' ? (
									<Send size={16} />
								) : reviewMode === 'mark_paid' ? (
									<Banknote size={16} />
								) : (
									<CheckCircle2 size={16} />
								)}
								{busy
									? 'Saving...'
									: reviewMode === 'pay'
										? 'Pay request'
										: reviewMode === 'mark_paid'
											? 'Confirm & mark paid'
											: reviewMode === 'approve'
												? 'Approve request'
												: 'Reject request'}
							</button>
						</>
					) : null
				}>
				{selected ? (
					<div className='space-y-4 text-sm'>
						<div className='rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4'>
							<p className='text-xs font-semibold uppercase tracking-wider text-indigo-700'>Financial Breakdown</p>
							<div className='mt-3 grid gap-3 sm:grid-cols-3'>
								<div className='rounded-lg bg-white p-3 shadow-xs border border-slate-100'>
									<p className='text-xs font-medium text-slate-500'>Requested Gross</p>
									<p className='mt-1 text-lg font-semibold text-slate-900'>{currency(selected.amount, selected.currency)}</p>
									<p className='text-xs text-slate-400'>Organizer withdrawal claim</p>
								</div>
								<div className='rounded-lg bg-white p-3 shadow-xs border border-slate-100'>
									<p className='text-xs font-medium text-slate-500'>Venue Spice Fee</p>
									<p className='mt-1 text-lg font-semibold text-emerald-700'>{currency(Number(selected.feeAmount || 0), selected.currency)}</p>
									<p className='text-xs text-slate-400'>
										{Number(selected.feePercent || 0) > 0 ? `${(Number(selected.feePercent) * 100).toFixed(Number(selected.feePercent) * 100 % 1 === 0 ? 0 : 1)}% platform retention` : 'No fee deducted'}
									</p>
								</div>
								<div className='rounded-lg bg-white p-3 shadow-xs border border-slate-100'>
									<p className='text-xs font-medium text-slate-500'>Organizer Receives</p>
									<p className='mt-1 text-lg font-semibold text-indigo-700'>{currency(Number(selected.netAmount ?? (Number(selected.amount) - Number(selected.feeAmount || 0))), selected.currency)}</p>
									<p className='text-xs text-slate-400'>Net payout via Stripe</p>
								</div>
							</div>
						</div>

						<div className='grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2'>
							<Detail label='Payee type' value={isInfluencerWithdrawal(selected) ? 'Influencer' : 'Organizer'} />
							<Detail label='Payee' value={selected.organization?.name ?? 'Unknown'} />
							<Detail label='Attributed event' value={selected.event?.title || (selected.metadata?.eventTitle as string) || 'All Events (Org-wide)'} />
							<Detail label='Requested by' value={selected.requestedByEmail ?? 'Unknown'} />
							<Detail label='Withdrawal type' value={withdrawalTypeLabel(selected)} />
							<Detail label='Available at request' value={currency(selected.availableBalanceSnapshot, selected.currency)} />
							<Detail label='Status' value={selected.status.replace(/_/g, ' ')} />
							<Detail label='Stripe account' value={selected.stripeAccountId ?? 'Not available'} />
							<Detail label='Stripe transfer' value={selected.stripeTransferId ?? 'Not paid yet'} />
							<Detail label='Stripe payout' value={selected.stripePayoutId ?? 'Not paid yet'} />
							<Detail label='Requested date' value={formatDate(selected.createdAt)} />
						</div>
						<DetailBlock label='Payee note' value={selected.requesterNote || 'No note provided.'} />
						{selected.status === 'failed' || Boolean(selected.metadata?.stripeErrorMessage) ? (
							<>
								<DetailBlock label='Failure reason' value={adminWithdrawalFailureReason(selected)} />
								<DetailBlock label='Payee-facing message' value={organizerWithdrawalMessage(selected)} />
							</>
						) : (
							<DetailBlock label='Admin note' value={selected.adminNote || 'No admin note yet.'} />
						)}
						{reviewMode === 'approve' ? (
							<div className='rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-900'>
								<p className='font-medium'>Approval summary:</p>
								<p className='mt-1 text-xs text-emerald-800 leading-relaxed'>
									Approving this request verifies that the organizer's account has sufficient eligible balance ({currency(Number(selected.amount), selected.currency)}). Once approved, the request moves to the admin payout queue where an admin can release the net transfer of {currency(Number(selected.netAmount ?? (Number(selected.amount) - Number(selected.feeAmount || 0))), selected.currency)}.
								</p>
							</div>
						) : null}
						{reviewMode === 'approve' || reviewMode === 'reject' ? (
							<label className='block'>
								<span className='font-medium text-slate-900'>Review note</span>
								<textarea
									value={note}
									onChange={(event) => setNote(event.target.value)}
									className='mt-2 min-h-24 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-secondary'
									placeholder='Add an optional internal note for this decision'
								/>
							</label>
						) : null}
						{reviewMode === 'mark_paid' ? (
							<div className='space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-slate-900'>
								<p className='text-xs font-medium text-teal-900 leading-relaxed'>
									Records that you already transferred these funds outside the automated button (e.g. directly in Stripe Dashboard). This marks the request <strong>Paid</strong> and updates the organizer&apos;s and event&apos;s Sales and Account balances without initiating another Stripe transfer.
								</p>
								<div className='grid gap-3 sm:grid-cols-2'>
									<label className='block'>
										<span className='text-xs font-semibold text-slate-700'>Actual amount sent ({selected.currency})</span>
										<input
											type='number'
											step='0.01'
											min='0.01'
											value={manualAmountPaid}
											onChange={(event) => setManualAmountPaid(event.target.value)}
											className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600'
										/>
									</label>
									<label className='block'>
										<span className='text-xs font-semibold text-slate-700'>Transfer method</span>
										<select
											value={manualMethod}
											onChange={(event) => setManualMethod(event.target.value)}
											className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600'
										>
											<option value='stripe_manual'>Stripe Manual Transfer</option>
											<option value='bank_transfer'>Bank / ACH / Wire</option>
											<option value='zelle'>Zelle</option>
											<option value='cash'>Cash / Check</option>
											<option value='other'>Other</option>
										</select>
									</label>
								</div>
								<label className='block'>
									<span className='text-xs font-semibold text-slate-700'>Stripe transfer / reference ID (optional)</span>
									<input
										type='text'
										value={manualReference}
										onChange={(event) => setManualReference(event.target.value)}
										placeholder='e.g. tr_1U... or po_1U...'
										className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600'
									/>
								</label>
								<label className='block'>
									<span className='text-xs font-semibold text-slate-700'>Admin note (optional)</span>
									<textarea
										value={note}
										onChange={(event) => setNote(event.target.value)}
										rows={2}
										placeholder='e.g. Sent manually from Stripe dashboard'
										className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600'
									/>
								</label>
							</div>
						) : null}
						{reviewMode === 'pay' ? (
							<div className='space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900'>
								<p className='font-medium'>Payment confirmation:</p>
								<p className='text-xs text-amber-800 leading-relaxed'>
									{isInfluencerWithdrawal(selected)
										? 'Paying this request will attempt a Stripe transfer and mark the reserved influencer commissions as withdrawn.'
										: `Paying this request will transfer ${currency(Number(selected.netAmount ?? (Number(selected.amount) - Number(selected.feeAmount || 0))), selected.currency)} directly to the organizer's connected Stripe account (${selected.stripeAccountId ?? 'account'}). Venue Spice retains ${currency(Number(selected.feeAmount || 0), selected.currency)} as platform fees. Current Stripe platform available balance is ${currency(stripeAvailable)}.`}
								</p>
							</div>
						) : null}
					</div>
				) : null}
			</Modal>

			<Modal
				open={showManualTransferModal}
				onClose={() => setShowManualTransferModal(false)}
				title='Record manual transfer'
				description='Log a payout you sent manually (e.g. from Stripe Dashboard) so it reflects in both Sales and Account balances for the event and organizer.'
				footer={
					<>
						<button className='rounded-xl border border-slate-200 px-4 py-2 text-sm' onClick={() => setShowManualTransferModal(false)}>
							Cancel
						</button>
						<button
							type='button'
							disabled={recordManualTransfer.isPending || !transferOrgId || !Number(transferAmount)}
							onClick={submitManualTransfer}
							className='inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50'
						>
							<Banknote size={16} />
							{recordManualTransfer.isPending ? 'Recording...' : 'Record transfer'}
						</button>
					</>
				}
			>
				<div className='space-y-4 text-sm'>
					<label className='block'>
						<span className='text-xs font-semibold text-slate-700'>Organizer / Organization *</span>
						<select
							value={transferOrgId}
							onChange={(event) => {
								setTransferOrgId(event.target.value);
								setTransferEventId('');
								setTransferAmount('');
							}}
							className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
						>
							<option value=''>Select organization...</option>
							{sortedOrgs.map((org) => (
								<option key={org.id} value={org.id}>
									{org.name} {org.contactEmail ? `(${org.contactEmail})` : ''}
								</option>
							))}
						</select>
					</label>

					{transferOrgId ? (
						<div className='rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700'>
							{orgBalanceQuery.isLoading ? (
								<span>Loading organizer balance...</span>
							) : selectedOrgBalance ? (
								<div className='grid grid-cols-3 gap-2'>
									<div>
										<p className='text-[10px] font-semibold uppercase text-slate-500'>Settled (Available)</p>
										<p className='mt-0.5 text-sm font-bold text-emerald-700'>{currency(selectedOrgBalance.available, selectedOrgBalance.currency)}</p>
									</div>
									<div>
										<p className='text-[10px] font-semibold uppercase text-slate-500'>Escrow (Pending)</p>
										<p className='mt-0.5 text-sm font-bold text-blue-700'>{currency(selectedOrgBalance.pending, selectedOrgBalance.currency)}</p>
									</div>
									<div>
										<p className='text-[10px] font-semibold uppercase text-slate-500'>Already Paid Out</p>
										<p className='mt-0.5 text-sm font-bold text-slate-900'>{currency(selectedOrgBalance.paidOut, selectedOrgBalance.currency)}</p>
									</div>
								</div>
							) : (
								<span>Could not load organization balance.</span>
							)}
						</div>
					) : null}

					{transferOrgId && selectedOrgBalance?.byEvent && selectedOrgBalance.byEvent.length > 0 ? (
						<label className='block'>
							<span className='text-xs font-semibold text-slate-700'>Event (optional — recommended to attribute payout to an event)</span>
							<select
								value={transferEventId}
								onChange={(event) => setTransferEventId(event.target.value)}
								className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
							>
								<option value=''>All Events (Organization-wide)</option>
								{selectedOrgBalance.byEvent.map((ev) => (
									<option key={ev.eventId} value={ev.eventId}>
										{ev.eventTitle} — Settled {currency(ev.available, selectedOrgBalance.currency)}
										{ev.pending > 0 ? ` · Escrow ${currency(ev.pending, selectedOrgBalance.currency)}` : ''}
									</option>
								))}
							</select>
						</label>
					) : null}

					<div className='grid gap-3 sm:grid-cols-2'>
						<label className='block'>
							<span className='text-xs font-semibold text-slate-700'>Transfer amount ({selectedOrgBalance?.currency || 'USD'}) *</span>
							<input
								type='number'
								step='0.01'
								min='0.01'
								value={transferAmount}
								onChange={(event) => setTransferAmount(event.target.value)}
								placeholder='0.00'
								className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
							/>
						</label>
						<label className='block'>
							<span className='text-xs font-semibold text-slate-700'>Transfer method</span>
							<select
								value={transferMethod}
								onChange={(event) => setTransferMethod(event.target.value)}
								className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
							>
								<option value='stripe_manual'>Stripe Manual Transfer</option>
								<option value='bank_transfer'>Bank / ACH / Wire</option>
								<option value='zelle'>Zelle</option>
								<option value='cash'>Cash / Check</option>
								<option value='other'>Other</option>
							</select>
						</label>
					</div>

					<label className='flex items-center gap-2 text-xs text-slate-700'>
						<input
							type='checkbox'
							checked={transferAllowPending}
							onChange={(event) => setTransferAllowPending(event.target.checked)}
							className='rounded border-slate-300'
						/>
						<span>Allow settling upcoming escrow balance if settled balance is lower</span>
					</label>

					<label className='block'>
						<span className='text-xs font-semibold text-slate-700'>Stripe transfer / reference ID (optional)</span>
						<input
							type='text'
							value={transferReference}
							onChange={(event) => setTransferReference(event.target.value)}
							placeholder='e.g. tr_1U... or po_1U...'
							className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
						/>
					</label>

					<label className='block'>
						<span className='text-xs font-semibold text-slate-700'>Note (optional)</span>
						<textarea
							value={transferNote}
							onChange={(event) => setTransferNote(event.target.value)}
							rows={2}
							placeholder='e.g. Paid directly via Stripe Dashboard'
							className='mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900'
						/>
					</label>
				</div>
			</Modal>
		</section>
	);
}

function adminWithdrawalFailureReason(request: WithdrawalRequest) {
	const adminMsg = typeof request.metadata?.adminMessage === 'string' ? request.metadata.adminMessage.trim() : '';
	const stripeMsg = typeof request.metadata?.stripeErrorMessage === 'string' ? request.metadata.stripeErrorMessage.trim() : '';
	if (adminMsg && stripeMsg && !adminMsg.includes(stripeMsg)) {
		return `${adminMsg} (Stripe: ${stripeMsg})`;
	}
	const value = adminMsg || stripeMsg || request.metadata?.errorMessage || request.adminNote;
	return typeof value === 'string' && value.trim() ? value : 'Payout failed.';
}

function organizerWithdrawalMessage(request: WithdrawalRequest) {
	const value = request.metadata?.userMessage ?? request.adminNote ?? request.metadata?.errorMessage;
	return typeof value === 'string' && value.trim() ? value : 'No organizer message yet.';
}

function isInfluencerWithdrawal(request: WithdrawalRequest) {
	return request.metadata?.beneficiaryType === 'influencer';
}

	function withdrawalTypeLabel(request: WithdrawalRequest) {
		const feePct = Number(request.feePercent ?? 0);
		const feeLabel = feePct > 0 ? ` (${(feePct * 100).toFixed(feePct * 100 % 1 === 0 ? 0 : 1)}% fee)` : ' (no fee)';
		if (request.withdrawalType === 'instant') return `Instant${feeLabel}`;
		if (request.withdrawalType === 'early') return `Early standard${feeLabel}`;
		return 'Standard (no fee after hold)';
	}

function sumStripeBalance(items?: Array<{ amount: number; currency: string }>) {
	return (items ?? [])
		.filter((item) => item.currency === 'USD')
		.reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function Detail({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className='text-xs font-medium uppercase tracking-wide text-slate-500'>{label}</p>
			<p className='mt-1 break-words text-slate-900'>{value}</p>
		</div>
	);
}

function DetailBlock({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className='font-medium text-slate-900'>{label}</p>
			<p className='mt-1 rounded-xl border border-slate-200 p-3 text-slate-600'>{value}</p>
		</div>
	);
}
