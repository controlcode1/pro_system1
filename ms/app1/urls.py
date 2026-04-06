from django.urls import path
from . import views

urlpatterns = [
    path('', views.index, name='index'),
    path('api/data/', views.get_data, name='get_data'),
    path('api/product/add/', views.add_product, name='add_product'),
    path('api/product/update/', views.update_product, name='update_product'),
    path('api/product/delete/', views.delete_product, name='delete_product'),
    path('api/sale/add/', views.add_sale, name='add_sale'),
    path('api/sale/delete/', views.delete_sale, name='delete_sale'),
    path('api/category/add/', views.add_category, name='add_category'),
    path('api/category/delete/', views.delete_category, name='delete_category'),
    path('api/barcode/', views.lookup_barcode, name='lookup_barcode'),
]