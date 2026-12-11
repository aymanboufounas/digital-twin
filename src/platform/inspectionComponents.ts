import type { AssetKind } from './factory';
import { partNames } from '../config/sensors';

export interface ComponentInfo { id: string; name: string; detail: string }
const item = (id: string, name: string, detail: string): ComponentInfo => ({ id, name, detail });

export const components: Record<AssetKind, ComponentInfo[]> = {
  pump: [
    item('motor', partNames.motor, 'The induction motor converts electrical power into shaft rotation.'),
    item('fan', partNames.fan, 'The shaft-mounted fan draws cooling air across the motor fins.'),
    item('drive', partNames.drive, 'The flexible coupling transfers torque from the motor to the pump shaft.'),
    item('guard', partNames.guard, 'The perforated cover encloses the rotating coupling.'),
    item('bearings', partNames.bearings, 'Two rolling-element bearings locate the pump shaft.'),
    item('volute', partNames.volute, 'The volute collects flow from the impeller and directs it into the discharge.'),
    item('inlet', partNames.inlet, 'The suction line carries water into the impeller eye.'),
    item('outlet', partNames.outlet, 'The discharge line carries pressurized water away from the pump.'),
    item('base', partNames.base, 'The common baseplate maintains alignment between the pump and its drive.'),
  ],
  compressor: [
    item('receiver', 'Air receiver', 'The horizontal vessel stores compressed air and smooths pressure fluctuations.'),
    item('head', 'Compressor head', 'Two finned cylinders shed heat as the pistons compress air.'),
    item('pistons', 'Piston assembly', 'The crankshaft and connecting rods turn rotary motion into piston travel.'),
    item('bearing', 'Crankshaft bearing', 'The drive-end bearing supports the crankshaft where it exits the crankcase beside the flywheel.'),
    item('drive', 'Belt drive', 'The motor pulley drives the larger compressor flywheel through a belt.'),
    item('manifold', 'Discharge manifold', 'The copper discharge line carries compressed air into the receiver.'),
  ],
  motor: [
    item('housing', 'Motor housing', 'The finned frame transfers heat to the surrounding air.'),
    item('windings', 'Stator windings', 'Three-phase current in the stator windings produces the rotating magnetic field.'),
    item('rotor', 'Rotor and shaft', 'Induced rotor current produces torque at the output shaft.'),
    item('endshield', 'End shields and bearings', 'The two end bearings keep the shaft concentric with the stator.'),
    item('terminal', 'Terminal box', 'The electrical terminals connect the three-phase feeder to the stator.'),
  ],
  conveyor: [
    item('belt', 'Transfer belt', 'The endless belt carries material along the upper run and returns underneath.'),
    item('rollers', 'Drums and idlers', 'The end drums turn the belt while intermediate idlers support its loaded span.'),
    item('drive', 'Geared drive', 'The reduction gearbox transfers motor torque to the driven end drum.'),
    item('frame', 'Support frame', 'Braced legs and longitudinal rails maintain alignment along the conveyor.'),
  ],
  fan: [
    item('casing', 'Duct casing', 'The circular inlet and flanged shell guide air across the axial impeller.'),
    item('impeller', 'Axial impeller', 'Pitched blades accelerate air along the duct.'),
    item('drive', 'Drive motor', 'The centrally mounted motor transmits torque directly to the impeller.'),
    item('guard', 'Intake grille', 'Concentric rings protect the intake while allowing air to pass.'),
    item('frame', 'Support frame', 'A braced cradle transfers fan loads to the mounting feet.'),
  ],
};
