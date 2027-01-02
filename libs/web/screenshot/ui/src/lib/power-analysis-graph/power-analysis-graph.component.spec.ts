import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { PowerAnalysisGraphComponent } from './power-analysis-graph.component';

describe('PowerAnalysisGraphComponent', () => {
  let component: PowerAnalysisGraphComponent;
  let fixture: ComponentFixture<PowerAnalysisGraphComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PowerAnalysisGraphComponent],
      // ngx-charts line chart uses @angular/animations triggers.
      providers: [provideNoopAnimations()],
    })
    .compileComponents();

    fixture = TestBed.createComponent(PowerAnalysisGraphComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
