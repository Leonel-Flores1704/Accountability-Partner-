import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataSourcesPage } from './data-sources.page';

describe('DataSourcesPage', () => {
  let component: DataSourcesPage;
  let fixture: ComponentFixture<DataSourcesPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(DataSourcesPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
