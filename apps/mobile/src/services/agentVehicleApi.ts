import { gql } from '@apollo/client';
import { api } from './apiClient';
import { client } from './apolloClient';
import Auth0DirectService from './auth0DirectService';
import { tokenAllowsHasuraRole } from '../utils/jwtHasura';
import { registerEnvChangeListener } from '../config/envSwitch';

export type VehicleType = { id: string; comment: string };

const SAVE_AGENT_VEHICLE = gql`
  mutation SaveAgentVehicle($id: uuid!, $vehicleTypeId: vehicle_types_enum!) {
    update_agents_by_pk(
      pk_columns: { id: $id }
      _set: { vehicle_type_id: $vehicleTypeId }
    ) {
      id
      vehicle_type_id
    }
  }
`;

let cached: VehicleType[] | null = null;
let inflight: Promise<VehicleType[]> | null = null;
let generation = 0;

registerEnvChangeListener(() => {
  generation += 1;
  cached = null;
  inflight = null;
});

export function getCachedVehicleTypes(): VehicleType[] | null {
  return cached;
}

export function getVehicleTypes(): Promise<VehicleType[]> {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  const gen = generation;
  const request = api
    .get<{ success: boolean; vehicle_types?: VehicleType[] }>('/vehicle_types')
    .then((res) => {
      if (
        !res?.success ||
        !Array.isArray(res.vehicle_types) ||
        res.vehicle_types.length === 0
      ) {
        throw new Error('Failed to load vehicle types');
      }
      if (gen === generation) cached = res.vehicle_types;
      return res.vehicle_types;
    })
    .finally(() => {
      if (inflight === request) inflight = null;
    });
  inflight = request;
  return request;
}

export async function saveAgentVehicle(
  agentId: string,
  vehicleTypeId: string
): Promise<string> {
  // Only the Hasura agent role can update vehicle_type_id. A user who also has
  // another persona may have a different default role.
  let token = await Auth0DirectService.getAccessToken();
  if (token && !tokenAllowsHasuraRole(token, 'agent')) {
    const refreshed = await Auth0DirectService.refreshAccessToken({
      active_persona: 'agent',
    });
    token = refreshed?.access_token ?? null;
  }
  if (!token || !tokenAllowsHasuraRole(token, 'agent')) {
    throw new Error('Unable to save vehicle for this session');
  }
  const result = await client.mutate<{
    update_agents_by_pk: { id: string; vehicle_type_id: string } | null;
  }>({
    mutation: SAVE_AGENT_VEHICLE,
    variables: { id: agentId, vehicleTypeId },
    context: { headers: { 'x-hasura-role': 'agent' } },
    errorPolicy: 'none',
  });
  const saved = result.data?.update_agents_by_pk;
  if (
    result.errors?.length ||
    !saved ||
    saved.id !== agentId ||
    saved.vehicle_type_id !== vehicleTypeId
  ) {
    throw new Error('Failed to save vehicle');
  }
  return saved.vehicle_type_id;
}
