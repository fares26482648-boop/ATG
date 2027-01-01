import { DistrictType } from '../../config/WorldConfig';
import { classifyDistrict } from '../../engine/world/WorldMath';

/** Provides environmental queries for coastal regions, wind intensity, and district info */
export class CoastalEnvironment {
  getDistrictAt(x: number, z: number): DistrictType {
    return classifyDistrict(x, z);
  }
}
