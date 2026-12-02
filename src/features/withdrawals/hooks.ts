import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ticketingApi } from '@/features/ticketing/api';
import {
	approveWithdrawalRequest,
	getOrganizerBalanceForAdmin,
	getStripeBalance,
	getWithdrawalRequests,
	markWithdrawalRequestPaid,
	payWithdrawalRequest,
	recordAdminManualTransfer,
	rejectWithdrawalRequest,
	type MarkWithdrawalPaidPayload,
	type RecordManualTransferPayload,
} from './api';

export function useWithdrawalRequests(status?: string) {
	return useQuery({
		queryKey: ['withdrawal-requests', status ?? 'all'],
		queryFn: () => getWithdrawalRequests(status),
	});
}

export function useStripeBalance() {
	return useQuery({
		queryKey: ['stripe-balance'],
		queryFn: getStripeBalance,
	});
}

export function useApproveWithdrawalRequest() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, note }: { id: string; note?: string }) => approveWithdrawalRequest(id, note),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['withdrawal-requests'] });
			void queryClient.invalidateQueries({ queryKey: ['stripe-balance'] });
		},
	});
}

export function useRejectWithdrawalRequest() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, note }: { id: string; note?: string }) => rejectWithdrawalRequest(id, note),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['withdrawal-requests'] });
		},
	});
}

export function usePayWithdrawalRequest() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: payWithdrawalRequest,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['withdrawal-requests'] });
			void queryClient.invalidateQueries({ queryKey: ['stripe-balance'] });
			void queryClient.invalidateQueries({ queryKey: ['admin-organizer-balance'] });
		},
	});
}

export function useMarkWithdrawalRequestPaid() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, payload }: { id: string; payload: MarkWithdrawalPaidPayload }) =>
			markWithdrawalRequestPaid(id, payload),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['withdrawal-requests'] });
			void queryClient.invalidateQueries({ queryKey: ['stripe-balance'] });
			void queryClient.invalidateQueries({ queryKey: ['admin-organizer-balance'] });
		},
	});
}

export function useRecordAdminManualTransfer() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (payload: RecordManualTransferPayload) => recordAdminManualTransfer(payload),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['withdrawal-requests'] });
			void queryClient.invalidateQueries({ queryKey: ['stripe-balance'] });
			void queryClient.invalidateQueries({ queryKey: ['admin-organizer-balance'] });
		},
	});
}

export function useAdminOrganizations(enabled = true) {
	return useQuery({
		queryKey: ['admin-organizations'],
		queryFn: ticketingApi.organizations,
		enabled,
	});
}

export function useAdminOrganizerBalance(organizationId?: string) {
	return useQuery({
		queryKey: ['admin-organizer-balance', organizationId],
		queryFn: () => getOrganizerBalanceForAdmin(organizationId || ''),
		enabled: Boolean(organizationId),
	});
}
