import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  ASSET_STATUSES,
  countAssetsByStatus,
  getAssetStatusLabel,
  getAvailableAssetCount,
  getTotalAssetCount,
  isValidAssetStatus,
} from '../utils/rentalAssets';

// Colour pairs (text, background) already used across the app for these meanings
const STATUS_COLORS = {
  AVAILABLE: { text: '#16A34A', background: '#F0FDF4' },
  RENTED: { text: '#2563EB', background: '#EFF6FF' },
  MAINTENANCE: { text: '#D97706', background: '#FEF3C7' },
  RETIRED: { text: '#64748B', background: '#F1F5F9' },
};

const assetWord = (count) => (count === 1 ? 'asset' : 'assets');

// Status pill for one asset, in the same colours as the status tiles
export function AssetStatusBadge({ status }) {
  const colors = STATUS_COLORS[status] ?? STATUS_COLORS.RETIRED;
  return (
    <View style={[styles.statusBadge, { backgroundColor: colors.background }]}>
      <Text style={[styles.statusBadgeText, { color: colors.text }]}>{getAssetStatusLabel(status) ?? 'Unknown status'}</Text>
    </View>
  );
}

/**
 * Availability of a listing's physical assets (e.g. 3 of 5 bikes available)
 * Counts come only from the asset records passed in, by each asset's own status (booking dates are not considered).
 * Renders nothing when there is no asset data, so a listing without assets never shows made-up inventory.
 * @param {object} props
 * @param {{ status: string }[]} [props.assets] - RentalAsset records from the backend, e.g. rental.assets
 * @param {object} [props.style] - style for the outer container (e.g. margins)
 * @param {boolean} [props.showAssetList=false] - also list every asset with its identifier and status
 * @param {string|null} [props.title='Physical Assets'] - section title; null hides it
 */
function RentalAssetSummary({ assets, style, showAssetList = false, title = 'Physical Assets' }) {
  if (!Array.isArray(assets)) {
    return null;
  }

  const total = getTotalAssetCount(assets);
  if (total === 0) {
    return null;
  }

  const available = getAvailableAssetCount(assets);
  // Rented, under maintenance or retired: counted from the same records, never made up
  const unavailable = total - available;
  const counts = countAssetsByStatus(assets);
  // Records with a status this app does not know are left out of the counts rather than shown as a real status
  const notCounted = assets.filter((asset) => asset !== null && typeof asset === 'object' && !isValidAssetStatus(asset.status)).length;

  const summary = `${available} of ${total} ${assetWord(total)} available`;
  const breakdown = ASSET_STATUSES.map((status) => `${counts[status]} ${getAssetStatusLabel(status).toLowerCase()}`).join(', ');

  return (
    <View style={style}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}

      <View style={styles.card}>
        {/* The counts are read as one summary; the asset rows below stay separate for screen readers */}
        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={`Physical assets: ${summary}, ${unavailable} unavailable. ${breakdown}.`}
        >
          <View style={styles.headlineRow}>
            <Text style={styles.headline}>
              <Text style={styles.headlineCount}>{available}</Text> of {total} {assetWord(total)} available
            </Text>
          </View>

          <View style={styles.statusGrid}>
            {ASSET_STATUSES.map((status) => {
              const colors = STATUS_COLORS[status];
              return (
                <View key={status} style={[styles.statusTile, { backgroundColor: colors.background }]}>
                  <Text style={[styles.statusCount, { color: colors.text }]}>{counts[status]}</Text>
                  <Text style={[styles.statusLabel, { color: colors.text }]}>{getAssetStatusLabel(status)}</Text>
                </View>
              );
            })}
          </View>

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total physical assets</Text>
            <Text style={styles.totalValue}>{total}</Text>
          </View>
          <View style={styles.countRow}>
            <Text style={styles.totalLabel}>Available</Text>
            <Text style={[styles.totalValue, styles.availableValue]}>{available}</Text>
          </View>
          <View style={styles.countRow}>
            <Text style={styles.totalLabel}>Unavailable</Text>
            <Text style={styles.totalValue}>{unavailable}</Text>
          </View>
        </View>

        {showAssetList ? (
          <View style={styles.assetList}>
            {assets
              .filter((asset) => asset !== null && typeof asset === 'object' && isValidAssetStatus(asset.status))
              .map((asset, index) => (
                <View
                  key={asset.id ?? `asset-${index}`}
                  style={[styles.assetRow, index > 0 && styles.assetRowDivider]}
                  accessible
                  accessibilityLabel={`${typeof asset.assetIdentifier === 'string' ? asset.assetIdentifier.trim() : `Asset ${index + 1}`}, ${getAssetStatusLabel(asset.status)}`}
                >
                  <View style={styles.assetText}>
                    <Text style={styles.assetIdentifier} numberOfLines={1}>
                      {typeof asset.assetIdentifier === 'string' && asset.assetIdentifier.trim()
                        ? asset.assetIdentifier.trim()
                        : `Asset ${index + 1}`}
                    </Text>
                    {typeof asset.notes === 'string' && asset.notes.trim() ? (
                      <Text style={styles.assetNotes} numberOfLines={2}>
                        {asset.notes.trim()}
                      </Text>
                    ) : null}
                  </View>
                  <AssetStatusBadge status={asset.status} />
                </View>
              ))}
          </View>
        ) : null}

        {notCounted > 0 ? (
          <Text style={styles.note}>
            {notCounted} {assetWord(notCounted)} with an unrecognised status {notCounted === 1 ? 'is' : 'are'} not included.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default React.memo(RentalAssetSummary);

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  card: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  headlineRow: {
    marginBottom: 12,
  },
  headline: {
    fontSize: 15,
    fontWeight: '500',
    color: '#475569',
  },
  headlineCount: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  // Two tiles per row on phones, wrapping instead of shrinking the text
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusTile: {
    flexGrow: 1,
    flexBasis: '45%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  statusCount: {
    fontSize: 18,
    fontWeight: '700',
  },
  statusLabel: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '600',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  totalLabel: {
    fontSize: 15,
    color: '#64748B',
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  countRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  availableValue: {
    color: '#16A34A',
  },
  assetList: {
    marginTop: 12,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  assetRowDivider: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  assetText: {
    flex: 1,
    marginRight: 10,
  },
  assetIdentifier: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  assetNotes: {
    marginTop: 2,
    fontSize: 13,
    color: '#64748B',
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  note: {
    marginTop: 8,
    fontSize: 12,
    color: '#94A3B8',
  },
});
