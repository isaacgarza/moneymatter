import { DEPRECIATION_PRESET, RecordId, VEHICLE_CLASS } from '@bt/shared/types';
import { IdColumn } from '@common/types/id-column';
import AssetDetails from '@models/asset-details.model';
import Users from '@models/users.model';
import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';

/**
 * What describes a vehicle, 1:1 with its `AssetDetails` row (the row exists only for vehicle
 * accounts). Make, model, year and class identify it; the depreciation columns drive its value
 * curve, and `valueLastComputedAt` stamps the cache of that curve.
 */
@Table({
  tableName: 'VehicleDetails',
  timestamps: true,
  freezeTableName: true,
})
export default class VehicleDetails extends Model {
  @Column(IdColumn())
  declare id: RecordId;

  @ForeignKey(() => AssetDetails)
  @Column({
    type: DataType.UUID,
    allowNull: false,
    unique: true,
  })
  assetDetailsId!: RecordId;

  @ForeignKey(() => Users)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
  })
  userId!: number;

  @Column({ type: DataType.STRING(100), allowNull: false })
  make!: string;

  @Column({ type: DataType.STRING(100), allowNull: false })
  model!: string;

  @Column({ type: DataType.STRING(100), allowNull: true })
  trim!: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  year!: number;

  @Column({ type: DataType.STRING(20), allowNull: false })
  vehicleClass!: VEHICLE_CLASS;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: DEPRECIATION_PRESET.classDefault,
  })
  depreciationPreset!: DEPRECIATION_PRESET;

  @Column({ type: DataType.DECIMAL(5, 2), allowNull: true })
  customAnnualRatePct!: string | null;

  @Column({ type: DataType.DECIMAL(5, 2), allowNull: false, defaultValue: 10 })
  salvageFloorPct!: string;

  @Column({ type: DataType.INTEGER, allowNull: true })
  currentMileage!: number | null;

  @Column({ type: DataType.DATE, allowNull: true })
  valueLastComputedAt!: Date | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => AssetDetails)
  assetDetails!: AssetDetails;

  @BelongsTo(() => Users)
  user!: Users;
}
